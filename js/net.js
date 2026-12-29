import { FaceLandmarker, FilesetResolver } from '../vendor/vision_bundle.mjs';
let file;
const create = async (runningMode, delegate, extra) => FaceLandmarker.createFromOptions(await (file ??= FilesetResolver.forVisionTasks('./vendor/wasm')), { baseOptions: { modelAssetPath: './vendor/face_landmarker.task', delegate }, runningMode, numFaces: 1, ...extra });
let photo, video;
export const photoNet = () => photo ??= create('IMAGE', 'CPU', { outputFacialTransformationMatrixes: true }).catch(e => { photo = null; throw e; });
export const videoNet = () => video ??= create('VIDEO', 'GPU', { outputFaceBlendshapes: true }).catch(() => create('VIDEO', 'CPU', { outputFaceBlendshapes: true })).catch(e => { video = null; throw e; });
