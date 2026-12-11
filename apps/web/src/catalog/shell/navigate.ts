/** Goes to a catalog URL (a hash-only change stays on the page and scrolls to the item). */
export function navigate(href: string): void {
  window.location.assign(href);
}
