(() => {
  const measurementId = 'G-1J16M3MPRV';
  const contentGroup = document.currentScript?.dataset.contentGroup;
  if (location.hostname !== 'rashidderev.github.io' || !/^G-[A-Z0-9]+$/.test(measurementId) || !contentGroup) return;

  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function gtag() {
    window.dataLayer.push(arguments);
  };

  window.gtag('js', new Date());
  window.gtag('config', measurementId, {
    content_group: contentGroup,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });

  const tag = document.createElement('script');
  tag.async = true;
  tag.src = 'https://www.googletagmanager.com/gtag/js?id=' + measurementId;
  document.head.append(tag);
})();
