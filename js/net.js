import { FaceLandmarker, FilesetResolver } from '../vendor/vision_bundle.mjs';
let file;
const create = async (runningMode, delegate, extra) => FaceLandmarker.createFromOptions(await (file ??= FilesetResolver.forVisionTasks('./vendor/wasm')), { baseOptions: { modelAssetPath: './vendor/face_landmarker.task', delegate }, runningMode, numFaces: runningMode === 'VIDEO' ? 2 : 1, ...extra });
// With numFaces 1 MediaPipe smooths video on its own, and the guide would lag behind the face: with 2 it does not.
let photo, video;
export const photoNet = () => photo ??= create('IMAGE', 'CPU', { outputFacialTransformationMatrixes: true }).catch(e => { photo = null; throw e; });
export const videoNet = () => video ??= create('VIDEO', 'GPU', { outputFaceBlendshapes: true }).catch(() => create('VIDEO', 'CPU', { outputFaceBlendshapes: true })).catch(e => { video = null; throw e; });
