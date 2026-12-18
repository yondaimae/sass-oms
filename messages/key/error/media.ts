export const mediaKeyError = {
    mediaNotFound: 'error.media.mediaNotFound',
    slugNotFound: 'error.media.slugNotFound',
    mediaFolderNotFound: 'error.media.mediaFolderNotFound',
}
export type MediaKeyError =
    (typeof mediaKeyError)[keyof typeof mediaKeyError];
