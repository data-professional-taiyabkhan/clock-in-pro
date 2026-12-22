# Face check models

Everything here runs on our own server (and `facetrack` + `yunet.f16` on the phone too). No picture or face number goes to another company.

| File | What it does | Where it comes from | Licence | What we changed |
|---|---|---|---|---|
| `yunet.f16` | Finds the face and five points on it | YuNet, 2023mar, from [opencv_zoo](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet) | MIT, © 2020 Shiqi Yu | Weights only, written out as 16-bit numbers |
| `facetrack.simd.wasm` | Runs YuNet | Ours, source in `src/facetrack.c` | – | – |
| `sface.onnx` | Turns a face into 128 numbers | SFace, 2021dec, from [opencv_zoo](https://github.com/opencv/opencv_zoo/tree/main/models/face_recognition_sface) | Apache 2.0 | Large weights stored as 16-bit numbers |
| `fas_v2_2.7.onnx`, `fas_v1se_4.0.onnx` | Tell a real face from a photo or a screen | MiniFASNetV2 and MiniFASNetV1SE from [Silent-Face-Anti-Spoofing](https://github.com/minivision-ai/Silent-Face-Anti-Spoofing) | Apache 2.0, © 2020 Minivision | Converted from PyTorch to ONNX |

The licence texts are in `licences/`. Keep them with the files.

The phone's copies are in `client/src/lib/face/assets/` and have to be the same files. The rules and limits are in `server/lib/face/check.ts`.
