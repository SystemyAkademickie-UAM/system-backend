/** Longest side of a stored entry image, in pixels. */
export const ENTRY_IMAGE_MAX_DIMENSION = 1600;

/** WebP quality used when re-encoding an entry image (1–100). */
export const ENTRY_IMAGE_WEBP_QUALITY = 80;

/** WebP encoder effort (0–6). Higher effort spends more CPU to save bytes. */
export const ENTRY_IMAGE_WEBP_EFFORT = 4;

/** Reject decoded images with more pixels than this (width × height, frames included by the decoder). */
export const ENTRY_IMAGE_MAX_INPUT_PIXELS = 40_000_000;

/** Animated GIF/WebP inputs with more frames than this are rejected. */
export const ENTRY_IMAGE_MAX_FRAMES = 200;

/** Entry-image optimizations allowed to run at the same time in this process. */
export const ENTRY_IMAGE_OPTIMIZER_CONCURRENCY = 2;

/** libvips worker threads inside sharp. One keeps memory predictable on a small host. */
export const ENTRY_IMAGE_SHARP_CONCURRENCY = 1;

/** MIME type written for every optimized entry image. */
export const ENTRY_IMAGE_OUTPUT_MIME = 'image/webp';

/** HTTP body `code` when the upload is not PNG, JPEG, GIF, or WebP. */
export const UNSUPPORTED_IMAGE_TYPE_CODE = 'unsupported_image_type';

/** HTTP body `code` when the image exceeds {@link ENTRY_IMAGE_MAX_INPUT_PIXELS}. */
export const IMAGE_DIMENSIONS_TOO_LARGE_CODE = 'image_dimensions_too_large';

/** HTTP body `code` when an animation has more than {@link ENTRY_IMAGE_MAX_FRAMES} frames. */
export const IMAGE_TOO_MANY_FRAMES_CODE = 'image_too_many_frames';
