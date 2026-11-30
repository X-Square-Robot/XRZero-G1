# XRZero-G1

**From human demonstrations to robot capabilities.**

XRZero-G1 is a visual-inertial data collection system from the **X Square Robot Team**. It captures human demonstrations of tabletop and mobile manipulation without requiring a robot at the collection site, connecting portable data collection with robot policy learning and evaluation.

## News

- **2026-11-30:** Initialized the XRZero-G1 repository with the project overview and contributor information.

## Overview

The system combines a head-mounted visual-inertial interface with two handheld grippers. Recordings bring together head and wrist views, tracked head and gripper motion, and gripper state. Supported hardware configurations also capture tactile or six-axis force/torque signals.

The workflow covers:

- **Multimodal collection:** capture human demonstrations of single-arm, bimanual, and mobile manipulation.
- **Motion processing:** align visual and motion streams, preserve calibration and coordinate conventions, and prepare trajectories for robot-specific action mapping.
- **Data curation:** review tracking continuity, synchronization, and task boundaries before constructing training samples.
- **Policy adaptation:** use robot-free target-task demonstrations for post-training.
- **Robot evaluation:** assess execution, task completion, generalization, and failure modes on the target platform.

## Training scope

Robot-free target-task post-training means that the adaptation stage uses human demonstrations rather than robot demonstrations of the target task. Earlier pre-training stages may include robot data. Robot deployment still requires platform-specific calibration, action mapping, control integration, and real-robot evaluation.

## Repository status

This initial revision contains the project overview and contributor information. Implementation code, hardware files, datasets, training configurations, and quantitative evaluation results are not included in this revision.

## Contributors

James Wang<sup>*</sup>, Primo Pu<sup>*</sup>, Twilight Tang<sup>*</sup>, Morri Qu<sup>*</sup>, Hansom Wu<sup>*</sup>, Sephiroth Tan<sup>*</sup>, Will Tian<sup>*</sup>, Ziwei Zeng<sup>*</sup>, Dashan Zhang<sup>*</sup>, Felix Yan<sup>*</sup>, PS Zhang, Ryan Yu, Colin Cai, Liam Song, Shalfun Li, Lian Ruan, Chris Pan, Vincent Chen, Qian Wang, Roy Gan<sup>†</sup>, Hao Wang<sup>‡</sup>.

<sup>*</sup> Core contributors · <sup>†</sup> Project leader · <sup>‡</sup> Corresponding author

## Related resources

- [QUANXTA Zero product overview](https://x2robot.com/pages/quanxtazero)
- [XRZero-G0](https://github.com/X-Square-Robot/XRZero-G0)
- [WALL-OSS / Wall-X](https://github.com/X-Square-Robot/wall-x)
