const image = /\b(?:images?|photos?|pictures?)\b|ইমেজ|ছবি|ফটো/iu;
const lookup = /\b(?:find|search|download|look up)\b|খুঁজ|খুজ|খোঁজ|সার্চ|ডাউনলোড/iu;
const bengaliTopics = {
  'ফুল': 'flowers', 'ফুলের': 'flowers', 'গোলাপ': 'roses', 'গোলাপের': 'roses',
  'পাহাড়': 'mountains', 'পাহাড়ের': 'mountains', 'নদী': 'river', 'নদীর': 'river',
  'বিড়াল': 'cat', 'বিড়ালের': 'cat', 'সমুদ্র': 'ocean', 'সমুদ্রের': 'ocean',
  'প্রকৃতি': 'nature', 'প্রকৃতির': 'nature', 'সূর্যাস্ত': 'sunset', 'সূর্যাস্তের': 'sunset',
  'লাল': 'red', 'সাদা': 'white', 'নীল': 'blue', 'হলুদ': 'yellow'
};
const coding = /\b(?:code|script|html|python|javascript|write a program)\b|কোড|স্ক্রিপ্ট|বানাও|তৈরি|তৈরী/iu;

export function imageSearchQuery(prompt) {
  if (!image.test(prompt) || !lookup.test(prompt) || coding.test(prompt)) return null;
  const topic = prompt.toLowerCase()
    .replace(/\b(?:find|search|download|look up|for|me|some|an?|the|online|from|web|internet|of|images?|photos?|pictures?|please|pexels|unsplash|free)\b/g, ' ')
    .replace(/উইকিমিডিয়া|আনস্প্ল্যাশ|আনপ্লাশ|আনস্প্লাশ|পেক্সেলস|পিক্সেল|পেক্সেল|ফ্রি|বিনামূল্যের|অনলাইন|ইন্টারনেট|থেকে|আমাকে|কিছু|একটি|একটা|বের করে|খুঁজে|খুজে|খোঁজো|সার্চ|ডাউনলোড|ইমেজ|ছবিগুলো|ছবি|ফটো|করে দাও|করো|দাও/g, ' ')
    .replace(/[।?!.,]+/g, ' ').trim().replace(/\s+/g, ' ');
  if (!topic) return {query: 'nature landscape', example: true};
  const query = topic.split(' ').map(word => Object.hasOwn(bengaliTopics, word) ? bengaliTopics[word] : word).join(' ');
  return {query, example: false};
}
