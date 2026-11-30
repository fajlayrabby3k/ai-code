const image = /\b(?:images?|photos?|pictures?)\b|ইমেজ|ছবি|ফটো/iu;
const lookup = /\b(?:find|search|download|look up)\b|খুঁজ|খুজ|খোঁজ|সার্চ|ডাউনলোড/iu;
const coding = /\b(?:code|script|html|python|javascript|write a program)\b|কোড|স্ক্রিপ্ট|বানাও|তৈরি|তৈরী/iu;

export function imageSearchQuery(prompt) {
  if (!image.test(prompt) || !lookup.test(prompt) || coding.test(prompt)) return null;
  const topic = prompt.toLowerCase()
    .replace(/\b(?:find|search|download|look up|for|me|some|an?|the|online|from|web|internet|of|images?|photos?|pictures?|please)\b/g, ' ')
    .replace(/অনলাইন|ইন্টারনেট|থেকে|আমাকে|কিছু|একটি|একটা|বের করে|খুঁজে|খুজে|খোঁজো|সার্চ|ডাউনলোড|ইমেজ|ছবিগুলো|ছবি|ফটো|করে দাও|করো|দাও/g, ' ')
    .replace(/[।?!.,]+/g, ' ').trim().replace(/\s+/g, ' ');
  if (!topic) return {query: 'nature landscape', example: true};
  return {query: /^(?:ফুল|ফুলের|ফুলের ছবি)$/u.test(topic) ? 'flowers' : topic, example: false};
}
