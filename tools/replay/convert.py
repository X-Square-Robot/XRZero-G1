"""Convert a Zero-G1 VIO episode with head and wrist videos into LeRobot v3."""
import argparse
import json
from fractions import Fraction
from pathlib import Path

import av
import numpy as np
import pyarrow as pa
import pyarrow.parquet as pq


SHARD = "chunk-000/file-000"
CAMERAS = {
    "head": ("head_left", "head_leftImg.mp4"),
    "left_wrist": ("left", "leftImg.mp4"),
    "right_wrist": ("right", "rightImg.mp4"),
}
HAND_NAMES = tuple(
    f"{side}.{axis}"
    for side in ("left", "right")
    for axis in ("x", "y", "z", "roll", "pitch", "yaw", "gripper")
)


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path, item):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(item, indent=2) + "\n", encoding="utf-8")


def parquet(root, name, table):
    path = root / f"{name}.parquet"
    path.parent.mkdir(parents=True, exist_ok=True)
    pq.write_table(table, path)


def stats(values):
    return {
        "min": np.min(values, axis=0).tolist(),
        "max": np.max(values, axis=0).tolist(),
        "mean": np.mean(values, axis=0).tolist(),
        "std": np.std(values, axis=0).tolist(),
        "count": [len(values)],
    }


def nearest_indices(source, times):
    right = np.searchsorted(source, times).clip(1, len(source) - 1)
    left = right - 1
    return np.where(times - source[left] <= source[right] - times, left, right)


def encode_camera(source, output, capture_time, target_time, fps):
    if len(capture_time) < 2 or not np.all(np.diff(capture_time) > 0):
        raise ValueError(f"Expected increasing camera timestamps for {source.name}")
    selected = nearest_indices(capture_time, target_time)
    output.parent.mkdir(parents=True, exist_ok=True)
    pixel_frames = []
    samples = set(np.linspace(0, len(selected) - 1, min(40, len(selected)), dtype=int))
    with av.open(str(source)) as original, av.open(str(output), mode="w", options={"movflags": "+faststart"}) as encoded:
        stream = original.streams.video[0]
        if stream.frames and stream.frames != len(capture_time):
            raise ValueError(f"{source.name}: {stream.frames} video frames vs {len(capture_time)} timestamps")
        video = encoded.add_stream("libx264", rate=fps)
        video.width = min(stream.width, 800) // 2 * 2
        video.height = round(stream.height * video.width / stream.width / 2) * 2
        video.pix_fmt = "yuv420p"
        video.options = {"crf": "21", "preset": "veryfast", "threads": "2"}
        index = 0
        for source_index, frame in enumerate(original.decode(stream)):
            if index == len(selected):
                break
            if source_index != selected[index]:
                continue
            frame = frame.reformat(width=video.width, height=video.height, format=video.pix_fmt)
            while index < len(selected) and selected[index] == source_index:
                frame.pts = index
                frame.time_base = Fraction(1, fps)
                if index in samples:
                    rgb = frame.to_ndarray(format="rgb24")[::8, ::8]
                    pixel_frames.append(rgb.reshape(-1, 3) / 255.0)
                for packet in video.encode(frame):
                    encoded.mux(packet)
                index += 1
        if index != len(selected):
            raise ValueError(f"{source.name}: only wrote {index}/{len(selected)} frames")
        for packet in video.encode():
            encoded.mux(packet)
        image_stats = stats(np.concatenate(pixel_frames))
        for key in ("min", "max", "mean", "std"):
            image_stats[key] = [[[value]] for value in image_stats[key]]
        image_stats["count"] = [len(samples)]
        info = {
            "video.height": video.height, "video.width": video.width, "video.channels": 3,
            "video.fps": fps, "video.codec": "h264", "video.pix_fmt": "yuv420p",
            "video.is_depth_map": False, "has_audio": False,
        }
        return {"dtype": "video", "shape": [video.height, video.width, 3],
                "names": ["height", "width", "channels"], "info": info}, image_stats


def hand_values(frame, world):
    values = []
    for hand in ("left", "right"):
        if world:
            values.extend(frame[f"ob_in_world_position_{hand}"])
            values.extend(frame[f"ob_in_world_rotation_{hand}"])
        else:
            values.extend(frame[f"robot_{hand}_pose_related_position_offset"])
            values.extend(frame[f"robot_{hand}_pose_related_rotation_offset"])
        values.append(frame[f"robot_{hand}_gripper_offset"])
    return values


def convert(source, output, fps):
    if fps < 1:
        raise ValueError("FPS must be positive")
    if output.exists():
        raise FileExistsError(f"Choose a new output directory: {output}")
    capture = read(source / f"{source.name}.json")
    instructions = read(source / "instruction.json")[source.name]
    task = instructions.get("detailed_instruction") or instructions["instruction"]
    records = capture["data"]
    stamps = np.asarray([record["timestamp"] for record in records], dtype=np.int64)
    if len(stamps) < 2:
        raise ValueError("At least two motion samples are required")
    t = (stamps - stamps[0]) / 1e9
    if len(t) < 2 or t[0] != 0 or not np.all(np.diff(t) > 0):
        raise ValueError("Expected increasing capture times relative to the first pose")
    target = np.arange(int(np.floor(t[-1] * fps)) + 1) / fps
    n = len(target)
    features, all_stats, cols = {}, {}, {}

    def vector(key, values, names, angular=(), nearest=False):
        values = np.asarray(values, dtype=np.float64)
        if values.shape != (len(t), len(names)) or not np.isfinite(values).all():
            raise ValueError(f"{key} has invalid sample dimensions or values")
        for axis in angular:
            values[:, axis] = np.unwrap(values[:, axis])
        values = (values[nearest_indices(t, target)] if nearest else
                  np.column_stack([np.interp(target, t, col) for col in values.T]))
        values = values.astype(np.float32)
        features[key] = {"dtype": "float32", "shape": [len(names)], "names": list(names)}
        cols[key] = pa.array(values.tolist(), type=pa.list_(pa.float32(), len(names)))
        all_stats[key] = stats(values)

    vector("observation.state", [hand_values(record, world=False) for record in records],
           HAND_NAMES, (3, 4, 5, 10, 11, 12))
    vector("observation.xrzero.hands_world", [hand_values(record, world=True) for record in records],
           HAND_NAMES, (3, 4, 5, 10, 11, 12))
    vector("observation.xrzero.head_world",
           [record["head_pose_odom_position"] + record["head_pose_odom_rotation"] for record in records],
           ("x", "y", "z", "roll", "pitch", "yaw"), (3, 4, 5))
    vector("observation.xrzero.base", [record["car_pose_odom_smooth"] for record in records],
           ("x", "y", "yaw"), (2,))
    vector("observation.xrzero.lift", [[record["lifting_mechanism_position"]] for record in records],
           ("height",))

    for key, arr, dtype in (
        ("timestamp", target, pa.float32()),
        ("frame_index", np.arange(n), pa.int64()),
        ("episode_index", np.zeros(n, dtype=np.int64), pa.int64()),
        ("index", np.arange(n), pa.int64()),
        ("task_index", np.zeros(n, dtype=np.int64), pa.int64()),
    ):
        features[key] = {"dtype": "float32" if key == "timestamp" else "int64",
                         "shape": [1], "names": None}
        cols[key] = pa.array(arr, type=dtype)
        all_stats[key] = {k: [v] if not isinstance(v, list) else v for k, v in stats(arr).items()}

    episode = {
        "episode_index": 0, "tasks": [task], "length": n,
        "data/chunk_index": 0, "data/file_index": 0, "dataset_from_index": 0, "dataset_to_index": n,
        "meta/episodes/chunk_index": 0, "meta/episodes/file_index": 0,
    }
    for camera, (sensor, filename) in CAMERAS.items():
        key = f"observation.images.{camera}"
        output_file = output / "videos" / key / f"{SHARD}.mp4"
        if any(record["camera_frames"][sensor]["index"] != i for i, record in enumerate(records)):
            raise ValueError(f"{camera}: expected one aligned video frame per motion sample")
        # The capture logs bind each decoder frame index to a motion timestamp.
        # The container frame rate can differ from the real capture rate.
        features[key], all_stats[key] = encode_camera(source / filename, output_file, t, target, fps)
        prefix = f"videos/{key}"
        episode.update({f"{prefix}/chunk_index": 0, f"{prefix}/file_index": 0,
                        f"{prefix}/from_timestamp": 0.0, f"{prefix}/to_timestamp": n / fps})
    for feature, metrics in all_stats.items():
        for metric, values in metrics.items():
            episode[f"stats/{feature}/{metric}"] = values

    parquet(output, f"data/{SHARD}", pa.table(cols))
    tasks = pa.table({"task_index": pa.array([0], type=pa.int64()), "__index_level_0__": [task]})
    # LeRobot uses the Pandas index of tasks.parquet for the task descriptions.
    pandas_index = {
        "index_columns": ["__index_level_0__"], "column_indexes": [],
        "columns": [
            {"name": "task_index", "field_name": "task_index", "pandas_type": "int64", "numpy_type": "int64", "metadata": None},
            {"name": None, "field_name": "__index_level_0__", "pandas_type": "unicode", "numpy_type": "object", "metadata": None},
        ],
        "creator": {"library": "pyarrow", "version": pa.__version__}, "pandas_version": "2.2.3",
    }
    parquet(output, "meta/tasks", tasks.replace_schema_metadata({b"pandas": json.dumps(pandas_index).encode()}))
    parquet(output, f"meta/episodes/{SHARD}", pa.Table.from_pylist([episode]))
    write_json(output / "meta/stats.json", all_stats)
    write_json(output / "meta/info.json", {
        "codebase_version": "v3.0", "robot_type": "xrzero_g1_vio", "total_episodes": 1,
        "total_frames": n, "total_tasks": 1, "chunks_size": 1000, "data_files_size_in_mb": 100,
        "video_files_size_in_mb": 200, "fps": fps, "splits": {"train": "0:1"},
        "data_path": "data/chunk-{chunk_index:03d}/file-{file_index:03d}.parquet",
        "video_path": "videos/{video_key}/chunk-{chunk_index:03d}/file-{file_index:03d}.mp4",
        "features": features,
    })
    print(f"Wrote {n} frames at {fps} Hz to {output}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("episode", type=Path)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--fps", type=int, default=30)
    args = parser.parse_args()
    convert(args.episode, args.output, args.fps)
