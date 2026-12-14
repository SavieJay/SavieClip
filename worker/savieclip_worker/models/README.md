# Face detection model

`face_detection_yunet_2023mar.onnx`: YuNet, from github.com/opencv/opencv_zoo (MIT, see `LICENSE-yunet`).
SHA-256 8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4.
Chosen because it finds small, distant faces (a preacher across a stage), runs on CPU in a few
milliseconds per frame, and ships inside OpenCV, with no extra service or download at runtime.
