# XRZero-G1: Cross-Embodiment Whole-Body Loco-Manipulation from Robot-Free Data

<p align="center"><strong>X Square Robot Team</strong> · <a href="#contributors">Contributors</a></p>

<p align="center">
  <a href="docs/XRZero-G1-Technical-Report.pdf"><img src="https://img.shields.io/badge/Paper-Technical%20Report%20(PDF)-b31b1b" alt="XRZero-G1 Technical Report PDF" height="28"></a>
  <a href="https://huggingface.co/datasets/x-square-robot/XRZero-G1-Data-Preview-100h"><img src="https://img.shields.io/badge/Dataset-XRZero--G1%20100h-ffd21e?logo=huggingface&logoColor=000" alt="XRZero-G1-Data-Preview-100h on Hugging Face" height="28"></a>
  <a href="#overview"><img src="https://img.shields.io/badge/Project-Overview-2f6c52" alt="Project overview" height="28"></a>
  <a href="https://x2robot.com/en/pages/quanxtazero"><img src="https://img.shields.io/badge/Product-QUANXTA%20Zero-27665f" alt="QUANXTA Zero product page" height="28"></a>
  <a href="https://github.com/X-Square-Robot/XRZero-G1/tree/main/tools/replay"><img src="https://img.shields.io/badge/Code-GitHub-24292f?logo=github" alt="Replay source code on GitHub" height="28"></a>
  <a href="#umi-viewer"><img src="https://img.shields.io/badge/Replay-UMI%20Viewer-336b9b" alt="UMI Viewer setup" height="28"></a>
  <a href="#citation"><img src="https://img.shields.io/badge/Cite-BibTeX-57606a" alt="BibTeX citation" height="28"></a>
</p>

XRZero-G1 uses portable visual-inertial odometry (VIO) to collect robot-free human demonstrations of tabletop and whole-body mobile manipulation. The system captures locomotion, height changes, and coordinated two-handed manipulation within the same episode. Policies post-trained on human demonstrations alone for the target task can transfer to different robot platforms.

<p align="center">
  <img src="assets/readme/whole-body-transfer.webp" alt="Standing and crouching Zero-G1 operators, with an arrow pointing to six mobile and tabletop robot platforms" width="100%"><br>
  <em>Whole-body demonstrations support skill transfer across mobile and tabletop robots.</em>
</p>

## News

- **2026-12-14** — Released the [XRZero-G1-Data-Preview-100h](https://huggingface.co/datasets/x-square-robot/XRZero-G1-Data-Preview-100h) dataset preview on Hugging Face.
- **2026-12-13** — Released the [XRZero-G1 Technical Report (PDF)](docs/XRZero-G1-Technical-Report.pdf) covering portable VIO capture fidelity, capture error-sensitivity analysis, automated curation, tactile transfer, tabletop scaling, and fixed-budget robot-free UMI DAgger.
- **2026-12-05** — Added the UMI Viewer, a LeRobot v3 converter for Zero-G1 VIO recordings, a [bundled replay episode](data/vio-snack-pickup/), and the [QUANTA X1 (EX001) robot model](assets/robots/ex001/).
- **2026-11-30** — Initialized the XRZero-G1 repository with the project overview and contributor information.

## Overview

The system combines a head-mounted visual-inertial interface with two handheld grippers. Recordings bring together head and wrist views, tracked head and gripper motion, and gripper state. Supported hardware configurations also capture tactile or six-axis force/torque signals.

<p align="center">
  <img src="assets/readme/zero-g1-capture-kit.webp" alt="QUANXTA Zero-G1 head-mounted VIO tracker and two handheld grippers" width="560">
</p>

### Data pipeline

- **Multimodal collection:** capture human demonstrations of single-arm, bimanual, and mobile manipulation.
- **Motion processing:** align visual and motion streams, preserve calibration and coordinate conventions, and prepare trajectories for robot-specific action mapping.
- **Data curation:** review tracking continuity, synchronization, and task boundaries before constructing training samples.
- **Policy adaptation:** use robot-free target-task demonstrations for post-training.
- **Robot evaluation:** assess execution, task completion, generalization, and failure modes on the target platform.

<p align="center">
  <img src="assets/readme/zero-g1-first-person.jpg" alt="First-person view of the two XRZero-G1 capture grippers writing XRZero-G1 on a whiteboard" width="960">
</p>

## Whole-body mobile manipulation

The Zero-G1 interface records locomotion and bimanual manipulation within the same episode. In the technical blog's mobile pick-and-place example, the operator collects the demonstration with handheld grippers. The QUANTA X1 Pro then approaches, picks up, and places the object autonomously.

| Human Demonstration | Autonomous Inference |
| --- | --- |
| ![Zero-G1 operator performing mobile pick and place](assets/readme/mobile-pick-and-place-human.gif) | ![QUANTA X1 Pro autonomously performing mobile pick and place](assets/readme/mobile-pick-and-place-inference.gif) |

The clips loop independently.

## Training scope

Robot-free target-task post-training means that the adaptation stage uses human demonstrations rather than robot demonstrations of the target task. Earlier pre-training stages may include robot data. Robot deployment still requires platform-specific calibration, action mapping, control integration, and real-robot evaluation.

## UMI Viewer

The UMI Viewer reads [LeRobotDataset v3.0](https://huggingface.co/docs/lerobot/lerobot-dataset-v3) Parquet files, episode metadata, and aligned MP4 video. Three camera views play alongside a 3D reconstruction of the recorded trajectories and plots for the wrists, grippers, planar base, and lift.

### Start the UMI Viewer

The viewer opens the bundled [VIO snack-pickup example](data/vio-snack-pickup/) by default. It contains one demonstration with 466 frames at 30 Hz, with synchronized head and wrist video.

Install Python 3.10 or later and Node.js 20 or later. Run the following from the repository root.

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r tools/replay/requirements.txt
npm ci --prefix tools/replay
python tools/replay/serve.py
```

Open [http://127.0.0.1:8872](http://127.0.0.1:8872/). Press **Play**, drag the timeline, or select a point on a plot to seek. The player shows the recorded gripper poses, head-derived base and lift channels, and schematic geometry for the mobile platform.

For a server running on a remote development machine, forward the loopback port before opening the same URL locally.

```bash
ssh -N -L 8872:127.0.0.1:8872 <development-host>
```

### Replay your own recording

To convert a Zero-G1 recording, provide the pose JSON, task instruction, and synchronized head-left and wrist MP4 streams. The converter resamples the capture to 30 Hz and preserves head, hand, base, and lift data.

```bash
python tools/replay/convert.py /path/to/vio-episode --output /tmp/xrzero-g1-lerobot
python tools/replay/serve.py --dataset /tmp/xrzero-g1-lerobot
```

If you already have a compatible LeRobot dataset, point `--dataset` at its directory.

## QUANTA X1 (EX001) robot model

The [QUANTA X1 (EX001) URDF and meshes](assets/robots/ex001/) are available for use in a URDF-compatible simulator or visualizer. Open [`ex001_robot.urdf`](assets/robots/ex001/ex001_robot.urdf) and keep the accompanying `mesh/` directory alongside it. The G1 UMI Viewer displays the captured grippers and a schematic mobile platform. The model files are distributed under [Apache 2.0](assets/robots/ex001/LICENSE).

## Contributors

James Wang<sup>*</sup>, Primo Pu<sup>*</sup>, Twilight Tang<sup>*</sup>, Morri Qu<sup>*</sup>, Hansom
Wu<sup>*</sup>, Sephiroth Tan<sup>*</sup>, Cosmo Chen<sup>*</sup>, Colin Cai<sup>*</sup>, Will Tian<sup>*</sup>, Asuka
Zeng<sup>*</sup>, Mount Zhang<sup>*</sup>, Felix Yan<sup>*</sup>, PS Zhang, Ryan Yu, Lily Li, Charles
Shen, Chris Pan, Jacky Xu, Shihao Han, Evan Yang, Wingmun Fung, Viggo Chen, Tim Ding, Frank Zhang, Ethan Yin, Liam Song,
Claire Zhao, Shalfun Li, Lian Ruan, Howard Chen, Vincent Chen, Qian Wang, Roy Gan<sup>†</sup>, Hao
Wang<sup>‡</sup>.

<sup>*</sup> Core contributors · <sup>†</sup> Project leader · <sup>‡</sup> Corresponding author

## Related resources

- [XRZero-G1 Technical Report (PDF)](docs/XRZero-G1-Technical-Report.pdf)
- [XRZero-G1-Data-Preview-100h (Hugging Face)](https://huggingface.co/datasets/x-square-robot/XRZero-G1-Data-Preview-100h)
- [QUANXTA Zero product overview](https://x2robot.com/en/pages/quanxtazero)
- [XRZero-G0](https://github.com/X-Square-Robot/XRZero-G0) · [XRZero-G0-3K dataset](https://huggingface.co/datasets/x-square-robot/XRZero-G0-3K)
- [WALL-OSS / Wall-X](https://github.com/X-Square-Robot/wall-x) · [WALL-OSS-1.0 technical blog](https://x2robot.com/blogs/wall-oss-1-en/)
- [WALL-WM-2.0](https://github.com/X-Square-Robot/wall-wm-2.0)

## Citation

If you use XRZero-G1 in your research, cite the project as follows.

```bibtex
@misc{wang2026xrzerog1,
  title = {{XRZero-G1}: Cross-Embodiment Whole-Body Loco-Manipulation from Robot-Free Data},
  author = {Wang, James and Pu, Primo and Tang, Twilight and
            Qu, Morri and Wu, Hansom and Tan, Sephiroth and
            Chen, Cosmo and Cai, Colin and Tian, Will and
            Zeng, Asuka and Zhang, Mount and Yan, Felix and
            Zhang, PS and Yu, Ryan and Li, Lily and
            Shen, Charles and Pan, Chris and Xu, Jacky and
            Han, Shihao and Yang, Evan and Fung, Wingmun and
            Chen, Viggo and
            Ding, Tim and Zhang, Frank and Yin, Ethan and
            Song, Liam and Zhao, Claire and Li, Shalfun and
            Ruan, Lian and Chen, Howard and Chen, Vincent and
            Wang, Qian and Gan, Roy and Wang, Hao},
  year = {2026},
  howpublished = {X Square Robot GitHub repository},
  url = {https://github.com/X-Square-Robot/XRZero-G1}
}
```
