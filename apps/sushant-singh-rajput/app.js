// Set this to your existing conversation URL when integrating.
// The placeholder creator identifier and selected theme are appended as query parameters.
const TALK_URL = '/sushant-singh-rajput/conversation.html?view=normal-call';
document.querySelector('.theme')?.addEventListener('click', event => {
  const dark = document.documentElement.dataset.theme !== 'dark';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  event.currentTarget.setAttribute('aria-label', `Switch to ${dark ? 'light' : 'dark'} theme`);
});
document.querySelector('#session-form')?.addEventListener('submit', event => {
  event.preventDefault();
  const url = new URL(TALK_URL, location.href);
  url.searchParams.set('creator', 'sushant-singh-rajput');
  url.searchParams.set('theme', document.documentElement.dataset.theme);
  location.href = url.href;
});
