/**
 * Charset for multipart header parameters such as `filename`.
 * Browsers send UTF-8; Multer defaults to latin1 and garbles non-ASCII names.
 */
export const MULTER_FILENAME_CHARSET = 'utf8';
