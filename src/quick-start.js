const helloPage = /^(?:(?:amake\s+)?(?:a\s+)?hello world(?:\s+html)?\s+(?:page|পেজ)\s+(?:create kore dao|create|বানাও|তৈরি করো)|(?:create|make|build)\s+(?:me\s+)?(?:a\s+)?hello world(?:\s+html)?\s+page|(?:আমাকে\s+)?(?:একটি\s+)?(?:hello world|হ্যালো ওয়ার্ল্ড)\s+(?:পেজ|ওয়েবপেজ)\s+(?:বানাও|তৈরি করো))[.!।]?$/iu;

const landingPage = /^(?:(?:create|build|make) (?:me )?(?:a )?(?:(?:simple|basic) )?(?:html )?landing page|(?:আমাকে )?(?:একটি |একটা )?(?:সাধারণ )?(?:html )?ল্যান্ডিং[ -]?পেজ (?:বানাও|বানিয়ে দাও|তৈরি করো|তৈরি করে দাও))[.!?।]?$/iu;

const salesPage = /^(?:(?:create|make|build) (?:me )?(?:a )?(?:(?:demo|sample) product sales page|sales page for (?:a )?(?:demo|sample) product)|(?:আমাকে )?(?:একটা |একটি )?ডেমো (?:প্রোডাক্ট|প্রডাক্ট|পণ্য)(?: ?এর|ের)? (?:সেলস|বিক্রয়) পেজ (?:তৈরি|তৈরী) (?:করে দাও|করো))[.!?।]?$/iu;

function salesDocument(bengali) {
  const copy = bengali ? {
    name: 'লুমা ডেস্ক ল্যাম্প', label: 'ডেমো পণ্য', title: 'কাজের টেবিলে আরামদায়ক আলো',
    description: 'পড়া, কাজ আর রাতের নোট লেখার জন্য নরম আলো। লুমার ছোট নকশা যেকোনো টেবিলে মানিয়ে যায়।',
    price: '৳২,৪৯০', button: 'পণ্যের বিবরণ', features: 'এক নজরে',
    items: ['আলোর তিনটি মাত্রা', 'সহজে ঘোরানো যায়', 'USB-C দিয়ে চার্জ'],
    sample: 'এটি একটি নমুনা পেজ। এখানে অর্ডার নেওয়া হয় না।'
  } : {
    name: 'Luma Desk Lamp', label: 'Demo product', title: 'A softer light for your desk',
    description: 'Soft light for reading, working, and late-night notes. Luma fits on even a small desk.',
    price: '$29', button: 'Product details', features: 'At a glance',
    items: ['Three brightness levels', 'Adjustable angle', 'USB-C charging'],
    sample: 'This is a sample page. Orders are unavailable.'
  };
  return `<!doctype html>
<html lang="${bengali ? 'bn' : 'en'}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${copy.name}</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, sans-serif; background: #f8f3eb; color: #29221e; }
    header, main, footer { max-width: 64rem; margin: auto; padding: 1.25rem; }
    .hero { padding: clamp(1.5rem, 5vw, 4rem); border-radius: 1.25rem; background: #362a26; color: #fff6ea; }
    h1 { font-size: clamp(2rem, 6vw, 4rem); line-height: 1.12; }
    p { line-height: 1.6; max-width: 42ch; }
    .price { display: block; margin: 1rem 0; font-size: 1.5rem; }
    .button { display: inline-block; padding: .75rem 1rem; border-radius: .55rem; background: #ffca91; color: #29221e; font-weight: bold; }
    ul { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr)); gap: .75rem; padding: 0; list-style: none; }
    li { padding: 1rem; border: 1px solid #e3d4c4; border-radius: .7rem; background: #fffaf4; }
  </style>
</head>
<body>
  <header><strong>${copy.name}</strong></header>
  <main>
    <section class="hero">
      <p>${copy.label}</p>
      <h1>${copy.title}</h1>
      <p>${copy.description}</p>
      <strong class="price">${copy.price}</strong>
      <a class="button" href="#details">${copy.button}</a>
    </section>
    <section id="details">
      <h2>${copy.features}</h2>
      <ul>${copy.items.map(item => `<li>${item}</li>`).join('')}</ul>
    </section>
  </main>
  <footer>${copy.sample}</footer>
</body>
</html>
`;
}

const helloDocument = `<!doctype html>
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
`;

const landingDocument = `<!doctype html>
<html lang="bn">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>সবুজ স্টুডিও</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, sans-serif; background: #f5f7f2; color: #163526; }
    header { padding: 1.2rem max(1.25rem, 6vw); background: #fff; border-bottom: 1px solid #dae5d9; }
    main { max-width: 68rem; margin: auto; padding: 1.25rem; }
    .hero { padding: clamp(2rem, 8vw, 5rem); background: #dcebdc; border-radius: 1.5rem; }
    h1 { font-size: clamp(2rem, 6vw, 4rem); margin: .45em 0; line-height: 1.1; }
    p { line-height: 1.6; }
    .highlight { display: inline-block; padding: .65rem 1rem; background: #23543a; color: white; border-radius: .65rem; }
    .features { display: grid; grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr)); gap: 1rem; }
    article { background: white; border: 1px solid #dae5d9; border-radius: 1rem; padding: 1rem; }
    footer { padding: 1rem 1.25rem 2rem; text-align: center; }
  </style>
</head>
<body>
  <header><strong>সবুজ স্টুডিও</strong></header>
  <main>
    <section class="hero">
      <h1>আপনার পরের আইডিয়ার জন্য একটি জায়গা</h1>
      <p>একটি পরিচ্ছন্ন, মোবাইলবান্ধব পেজে আপনার কাজ বা সেবা পরিচয় করিয়ে দিন।</p>
      <a class="highlight" href="#features">বৈশিষ্ট্য দেখুন</a>
    </section>
    <section id="features">
      <h2>বৈশিষ্ট্য</h2>
      <div class="features">
        <article><h3>সব পর্দায় মানানসই</h3><p>ফোন ও ডেস্কটপে পড়তে সুবিধা হয়।</p></article>
        <article><h3>সহজে সম্পাদনযোগ্য</h3><p>একটি ফাইলেই লেখা ও স্টাইল বদলান।</p></article>
        <article><h3>দ্রুত চালু করুন</h3><p>HTML ফাইলটি সরাসরি ব্রাউজারে খুলুন।</p></article>
      </div>
    </section>
  </main>
  <footer>সবুজ স্টুডিও</footer>
</body>
</html>
`;

const englishLandingCopy = {
  'সবুজ স্টুডিও': 'Green Studio',
  'আপনার পরের আইডিয়ার জন্য একটি জায়গা': 'A home for your next idea',
  'একটি পরিচ্ছন্ন, মোবাইলবান্ধব পেজে আপনার কাজ বা সেবা পরিচয় করিয়ে দিন।': 'Introduce your work or services on a clean, mobile-friendly page.',
  'বৈশিষ্ট্য দেখুন': 'Explore features',
  'বৈশিষ্ট্য': 'Features',
  'সব পর্দায় মানানসই': 'Works on any screen',
  'ফোন ও ডেস্কটপে পড়তে সুবিধা হয়।': 'Easy to read on phones and desktops.',
  'সহজে সম্পাদনযোগ্য': 'Easy to edit',
  'একটি ফাইলেই লেখা ও স্টাইল বদলান।': 'Update the copy and styles in a single file.',
  'দ্রুত চালু করুন': 'Quick to launch',
  'HTML ফাইলটি সরাসরি ব্রাউজারে খুলুন।': 'Open the HTML file directly in a browser.'
};

export function quickStart(prompt, paths, selectedFile) {
  if (selectedFile) return null;
  const normalized = prompt.trim().replace(/\s+/g, ' ');
  const sales = salesPage.test(normalized);
  const landing = landingPage.test(normalized);
  if (!sales && !landing && !helloPage.test(normalized)) return null;
  const bengali = /[\p{Script=Bengali}]|\b(?:amake|kore dao)\b/iu.test(prompt);
  let content = sales ? salesDocument(bengali) : landing ? landingDocument : helloDocument;
  if (landing && !bengali) {
    content = content.replace('lang="bn"', 'lang="en"');
    for (const [source, translated] of Object.entries(englishLandingCopy)) {
      content = content.replaceAll(source, translated);
    }
  }
  const existing = new Set(paths);
  const slug = sales ? 'sales-page' : landing ? 'landing-page' : 'hello-world';
  let name = 'index.html';
  if (existing.has(name)) name = slug + '.html';
  for (let index = 2; existing.has(name); index++) name = `${slug}-${index}.html`;
  return {
    answer: bengali
      ? `স্টার্টার টেমপ্লেট থেকে ${name} প্রস্তাব করেছি। কোড দেখে অনুমোদন দিন।`
      : `Proposed ${name} from a starter template. Review the code before saving.`,
    files: [{path: name, content}]
  };
}
