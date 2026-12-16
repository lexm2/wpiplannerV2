/**
 * Firefox has no `isMobile`, so a phone is a touch viewport with an iPhone
 * user agent, which is what turns `html.is-mobile` on.
 */
export const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

export const PHONE = { width: 390, height: 844 };
