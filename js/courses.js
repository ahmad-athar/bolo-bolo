// The language courses. Each one has its own word list, units and stories (CSV files in content/),
// and its own voice, praise words and keyboard. Progress for every course is kept by word ID.

const ARABIC_KEYS = [
  'ا', 'ب', 'ت', 'ث', 'ج', 'ح', 'خ',
  'د', 'ذ', 'ر', 'ز', 'س', 'ش', 'ص',
  'ض', 'ط', 'ظ', 'ع', 'غ', 'ف', 'ق',
  'ك', 'ل', 'م', 'ن', 'ه', 'و', 'ي',
  'ة', 'ى', 'ء', 'أ', 'إ', 'آ', 'ؤ', 'ئ',
];

export const COURSES = {
  es: {
    id: 'es',
    name: 'Spanish',
    icon: 'ñ',
    lang: 'es', // voice and text language
    listen: 'es-MX', // what the speech recogniser listens for
    dir: 'ltr',
    column: 'Spanish', // the header of the word columns in the CSV files
    files: { words: 'spanish-words.csv', units: 'spanish-units.csv', stories: 'spanish-stories.csv' },
    hello: '¡Hola',
    praise: [['¡Muy bien!'], ['¡Excelente!'], ['¡Bravo!'], ['¡Genial!'], ['¡Perfecto!']],
    almost: ['¡Casi!', 'Almost!'],
    finished: ['¡Terminaste!'],
    wellDone: '¡Muy bien!',
    keys: ['á', 'é', 'í', 'ó', 'ú', 'ñ', 'ü', '¿', '¡'],
    placeholder: 'Escribe aquí',
    testLine: '¡Hola! ¿Cómo estás? Me llamo Lola.',
    voiceHelp: 'download Spanish (United States or Mexico)',
  },
  ar: {
    id: 'ar',
    name: 'Arabic',
    icon: 'ع',
    lang: 'ar',
    listen: 'ar-SA',
    dir: 'rtl',
    column: 'Arabic',
    files: { words: 'arabic-words.csv', units: 'arabic-units.csv', stories: 'arabic-stories.csv' },
    letters: true, // shows English letters under Arabic words, if the grown-ups setting is on
    hello: 'مَرْحَبًا',
    praise: [['مُمْتَاز!', 'Excellent!'], ['أَحْسَنْت!', 'Well done!'], ['رَائِع!', 'Wonderful!'], ['جَمِيلٌ جِدًّا!', 'Very good!']],
    almost: ['تَقْرِيبًا!', 'Almost!'],
    finished: ['أَحْسَنْت!', 'Well done!'],
    wellDone: 'أَحْسَنْت!',
    keys: ARABIC_KEYS,
    keypadOnly: true, // most phones here have no Arabic keyboard, so the app shows its own
    placeholder: 'اُكْتُبْ هُنَا',
    testLine: 'مَرْحَبًا! أَنَا لُولَا. كَيْفَ حَالُك؟',
    voiceHelp: 'download Arabic',
  },
};

export const LANGUAGE_COURSES = Object.keys(COURSES);
