const helloPage = /^(?:(?:amake\s+)?(?:a\s+)?hello world(?:\s+html)?\s+(?:page|পেজ)\s+(?:create kore dao|create|বানাও|তৈরি করো)|(?:create|make|build)\s+(?:me\s+)?(?:a\s+)?hello world(?:\s+html)?\s+page|(?:আমাকে\s+)?(?:একটি\s+)?(?:hello world|হ্যালো ওয়ার্ল্ড)\s+(?:পেজ|ওয়েবপেজ)\s+(?:বানাও|তৈরি করো))[.!।]?$/iu;

export function quickStart(prompt, paths, selectedFile) {
  if (selectedFile || !helloPage.test(prompt.trim().replace(/\s+/g, ' '))) return null;
  const existing = new Set(paths);
  let name = 'index.html';
  if (existing.has(name)) name = 'hello-world.html';
  for (let index = 2; existing.has(name); index++) name = `hello-world-${index}.html`;
  return {
    answer: /[\p{Script=Bengali}]|\b(?:amake|kore dao)\b/iu.test(prompt)
      ? `স্টার্টার টেমপ্লেট থেকে ${name} প্রস্তাব করেছি। কোড দেখে অনুমোদন দিন।`
      : `Proposed ${name} from a starter template. Review the code before saving.`,
    files: [{path: name, content: `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Hello, World!</title>
</head>
<body>
  <main><h1>Hello, World!</h1></main>
</body>
</html>
`}]
  };
}
