export function languageOf(cookieHeader = '') {
  const value = cookieHeader.split(';').map((part) => part.trim())
    .find((part) => part.startsWith('sidec_lang='))?.slice('sidec_lang='.length);
  return value === 'en' ? 'en' : 'es';
}

export function languageCookie(language) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `sidec_lang=${language}; Path=/; Max-Age=31536000; SameSite=Lax; HttpOnly${secure}`;
}

export function localizedView(view, language) {
  return language === 'es' && !view.endsWith('-es') ? `${view}-es` : view;
}
