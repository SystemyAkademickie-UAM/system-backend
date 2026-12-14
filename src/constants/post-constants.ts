/**
 * Maximum character length of a group post title.
 * Matches the frontend `POST_TITLE_MAX_LENGTH` (`NAME_MAX_LENGTH`).
 */
export const POST_TITLE_MAX_LENGTH = 64;

/**
 * Maximum character length of a group post body.
 * Stored as CommonMark + GFM markdown source in `education.posts.content`.
 * There is no database constraint; existing longer rows stay readable.
 */
export const POST_CONTENT_MAX_LENGTH = 5000;
