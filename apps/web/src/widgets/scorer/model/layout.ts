/**
 * The remote layout (spec §4.5, §7.2): wide AND tall, the same condition as the `rail` CSS variant in tokens.css.
 * It changes which components render (a permanent referee column instead of the sheet), so it is read in JS;
 * phone portrait vs landscape is CSS only (`short` variant).
 */
export const REMOTE_QUERY = '(width >= 820px) and (height >= 500px)';
