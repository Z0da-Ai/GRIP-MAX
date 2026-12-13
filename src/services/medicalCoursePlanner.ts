import { authenticatedApiFetch } from '../firebase';
import {
  AiEngineMode,
  AppLang,
  CourseCheckpoint,
  LectureAnalysis,
  LectureComplexityFactors,
  LectureTimeBreakdown,
  MedicalCourseRoadmap,
  MedicalDifficulty,
  MedicalPriority,
} from '../types/grip';

interface ExtractedSlide {
  pageNumber: number;
  title: string;
  text: string;
  wordCount: number;
  hasDiagramOrTable: boolean;
}

interface ExtractedLectureDocument {
  fileName: string;
  lectureName: string;
  slides: ExtractedSlide[];
  mediaCount: number;
}

// Domain-specific medical & scientific complexity lexicons (EN + AR)
const MECHANISM_PATTERNS = [
  /\b(mechanism|pathway|cascade|receptor|transporter|channel|enzyme|phosphorylation|depolarization|repolarization|action potential|ATP|cAMP|G-protein|Gq|Gs|Gi|feedback|homeostasis|synthesis|secretion|metabolism|glycolysis|krebs|citric|oxidation|sympathetic|parasympathetic|autonomic|synapse|neurotransmitter|signal transduction|inhibition|activation|potentiation|clearance|half-life|bioavailability|pharmacokinetics|pharmacodynamics|first-pass)\b/gi,
  /(آلية|مسار|مستقبلات|إنزيم|انزيم|قنوات|استقطاب|تفاعل|تمثيل غذائي|إفراز|تثبيط|تنشيط|ناقل عصبي|تنظيم|حركية الدواء)/gi,
];

const PHARMA_MEMORY_PATTERNS = [
  /\b(classification|class|drug|agonist|antagonist|blocker|inhibitor|adverse effect|side effect|toxicity|contraindication|interaction|indication|dosage|dose|beta-blocker|alpha|muscarinic|nicotinic|cholinergic|adrenergic|antibiotic|penicillin|cephalosporin|macrolide|statin|diuretic|ACE inhibitor|ARB|NSAID|opioid|steroid|antihypertensive|anticoagulant|insulin|antidote|syndrome|triad|criteria)\b/gi,
  /(تصنيف|أعراض جانبية|موانع الاستعمال|تداخلات|جرعة|سمّية|مضاد حيوي|مضادات|دواء|أدوية|أثر جانبي|ترياد)/gi,
];

const CLINICAL_PATTERNS = [
  /\b(clinical|patient|presentation|diagnosis|differential|management|treatment|therapy|prognosis|complication|symptom|sign|lesion|palsy|fracture|hemorrhage|ischemia|infarction|shock|failure|edema|hypertension|diabetes|sepsis|anemia|asthma|COPD|ECG|EKG|MRI|CT scan|biopsy|case|scenario|emergency|acute|chronic)\b/gi,
  /(إكلينيكي|سريري|مريض|تشخيص|علاج|مضاعفات|أعراض|حالة|طوارئ|شلل|كسر|نزيف|قصور|ضغط الدم|سكري)/gi,
];

const CONFUSING_PATTERNS = [
  /\b(versus|vs\.?|compare|comparison|difference|differentiate|distinguish|exception|except|paradox|mimic|unlike|whereas|however|contrast|pitfall|confus|similar to|mistaken for)\b/gi,
  /(مقارنة|الفرق بين|مقابل|استثناء|بعكس|تشابه|خلي بالك|يُخلط بين)/gi,
];

const INTEGRATION_PATTERNS = [
  /\b(anatomy|physiology|biochemistry|pathology|microbiology|immunology|histology|embryology|genetics|nerve|plexus|artery|vein|cortex|nephron|alveoli|myocardium|hepatocyte|cytokine|antibody|HLA)\b/gi,
  /(أناتومي|تشريح|فسيولوجي|باثولوجي|كيمياء حيوية|مناعة|أنسجة|أعصاب|شريان|وريد)/gi,
];

const VISUAL_PATTERNS = [
  /\b(figure|fig\.?|diagram|chart|graph|table|illustration|schematic|histology|x-ray|radiograph|ultrasound|flowchart|algorithm|map)\b/gi,
  /(شكل|رسم|جدول|مخطط|صورة|أشعة)/gi,
];

function cleanFileNameToTitle(fileName: string): string {
  return fileName
    .replace(/\.[^/.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function countUniqueMatches(text: string, patterns: RegExp[]): string[] {
  const found = new Set<string>();
  for (const regex of patterns) {
    const matches = text.match(regex) || [];
    for (const m of matches) {
      const clean = m.trim();
      if (clean.length >= 2) found.add(clean);
    }
  }
  return Array.from(found);
}

function extractTitleFromSlideText(text: string, pageNumber: number, lang: AppLang): string {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/^[•\-–*#0-9.\s]+/, '').trim())
    .filter((l) => l.length >= 4 && l.length <= 95);

  if (lines.length > 0) {
    return lines[0];
  }
  const snippet = text.trim().split(/\s+/).slice(0, 7).join(' ');
  if (snippet.length >= 4) return snippet;
  return lang === 'ar' ? `الجزء ${pageNumber}` : `Section ${pageNumber}`;
}

async function extractPptxDocument(file: File, lang: AppLang): Promise<ExtractedLectureDocument> {
  const buf = await file.arrayBuffer();
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(buf);

  const slideEntries = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const na = parseInt(a.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
      const nb = parseInt(b.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
      return na - nb;
    });

  const mediaCount = Object.keys(zip.files).filter((name) => /^ppt\/media\//i.test(name)).length;
  const parser = new DOMParser();
  const slides: ExtractedSlide[] = [];

  for (let i = 0; i < slideEntries.length; i++) {
    const xml = await zip.files[slideEntries[i]].async('string');
    const doc = parser.parseFromString(xml, 'application/xml');
    const paragraphs: string[] = [];
    const pNodes = Array.from(doc.getElementsByTagName('a:p'));
    for (const p of pNodes) {
      const tNodes = Array.from(p.getElementsByTagName('a:t'));
      const line = tNodes
        .map((t) => t.textContent || '')
        .join('')
        .trim();
      if (line) paragraphs.push(line);
    }
    const text = paragraphs.join('\n').trim();
    const wordCount = text ? text.split(/\s+/).filter(Boolean).length : 0;
    const hasTableOrImg = /<a:tbl\b|<p:pic\b|<a:blip\b/i.test(xml);

    slides.push({
      pageNumber: i + 1,
      title: extractTitleFromSlideText(text, i + 1, lang),
      text,
      wordCount,
      hasDiagramOrTable: hasTableOrImg || VISUAL_PATTERNS.some((rx) => rx.test(text)),
    });
  }

  return {
    fileName: file.name,
    lectureName: cleanFileNameToTitle(file.name),
    slides:
      slides.length > 0
        ? slides
        : [
            {
              pageNumber: 1,
              title: cleanFileNameToTitle(file.name),
              text: cleanFileNameToTitle(file.name),
              wordCount: 40,
              hasDiagramOrTable: mediaCount > 0,
            },
          ],
    mediaCount,
  };
}

async function extractDocxDocument(file: File, lang: AppLang): Promise<ExtractedLectureDocument> {
  const buf = await file.arrayBuffer();
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(buf);
  const docFile = zip.files['word/document.xml'];
  const mediaCount = Object.keys(zip.files).filter((name) => /^word\/media\//i.test(name)).length;

  if (!docFile) {
    return extractPlainTextDocument(file, lang);
  }

  const xml = await docFile.async('string');
  const parser = new DOMParser();
  const doc = parser.parseFromString(xml, 'application/xml');
  const pNodes = Array.from(doc.getElementsByTagName('w:p'));

  const paragraphs: string[] = [];
  for (const p of pNodes) {
    const tNodes = Array.from(p.getElementsByTagName('w:t'));
    const line = tNodes
      .map((t) => t.textContent || '')
      .join('')
      .trim();
    if (line) paragraphs.push(line);
  }

  // Group into realistic logical pages (~280 words per page)
  const slides: ExtractedSlide[] = [];
  let currentChunk: string[] = [];
  let currentWords = 0;

  for (const para of paragraphs) {
    const w = para.split(/\s+/).filter(Boolean).length;
    if (currentWords > 240 && currentChunk.length > 0) {
      const joined = currentChunk.join('\n');
      const idx = slides.length + 1;
      slides.push({
        pageNumber: idx,
        title: extractTitleFromSlideText(joined, idx, lang),
        text: joined,
        wordCount: currentWords,
        hasDiagramOrTable: VISUAL_PATTERNS.some((rx) => rx.test(joined)),
      });
      currentChunk = [];
      currentWords = 0;
    }
    currentChunk.push(para);
    currentWords += w;
  }

  if (currentChunk.length > 0) {
    const joined = currentChunk.join('\n');
    const idx = slides.length + 1;
    slides.push({
      pageNumber: idx,
      title: extractTitleFromSlideText(joined, idx, lang),
      text: joined,
      wordCount: currentWords,
      hasDiagramOrTable: VISUAL_PATTERNS.some((rx) => rx.test(joined)),
    });
  }

  return {
    fileName: file.name,
    lectureName: cleanFileNameToTitle(file.name),
    slides:
      slides.length > 0
        ? slides
        : [
            {
              pageNumber: 1,
              title: cleanFileNameToTitle(file.name),
              text: cleanFileNameToTitle(file.name),
              wordCount: 50,
              hasDiagramOrTable: mediaCount > 0,
            },
          ],
    mediaCount,
  };
}

async function extractPdfDocument(file: File, lang: AppLang): Promise<ExtractedLectureDocument> {
  const buf = await file.arrayBuffer();

  try {
    const pdfjsLib = await import('pdfjs-dist');
    if (pdfjsLib.GlobalWorkerOptions) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
        'pdfjs-dist/build/pdf.worker.min.mjs',
        import.meta.url
      ).toString();
    }

    const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buf.slice(0)) });
    const pdf = await loadingTask.promise;
    const slides: ExtractedSlide[] = [];

    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const textContent = await page.getTextContent();
      const lines: string[] = [];
      let currentLine = '';
      let lastY: number | null = null;

      for (const item of textContent.items) {
        if (!('str' in item)) continue;
        const str = item.str;
        const y = Array.isArray(item.transform) ? Math.round(item.transform[5]) : null;
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 6) {
          if (currentLine.trim()) lines.push(currentLine.trim());
          currentLine = str;
        } else {
          currentLine += (currentLine && !currentLine.endsWith(' ') ? ' ' : '') + str;
        }
        lastY = y;
      }
      if (currentLine.trim()) lines.push(currentLine.trim());

      const text = lines.join('\n').trim();
      const wordCount = text ? text.split(/\s+/).filter(Boolean).length : 0;

      slides.push({
        pageNumber: p,
        title: extractTitleFromSlideText(text, p, lang),
        text,
        wordCount,
        hasDiagramOrTable:
          wordCount < 35 || VISUAL_PATTERNS.some((rx) => rx.test(text)),
      });
    }

    return {
      fileName: file.name,
      lectureName: cleanFileNameToTitle(file.name),
      slides,
      mediaCount: slides.filter((s) => s.hasDiagramOrTable).length,
    };
  } catch {
    // Robust offline binary fallback if PDF worker cannot spin up
    const rawText = new TextDecoder('latin1').decode(buf);
    const pageMatches = rawText.match(/\/Type\s*\/Page\b/g);
    const estPages = Math.max(1, Math.min(200, pageMatches ? pageMatches.length : Math.round(file.size / 45_000) || 10));
    const readableChunks = (rawText.match(/[A-Za-z0-9\u0600-\u06FF][A-Za-z0-9\u0600-\u06FF ,.;:()/-]{6,120}/g) || [])
      .filter((s) => !/^(obj|endobj|stream|endstream|xref|trailer|FlateDecode)/i.test(s.trim()))
      .slice(0, 400);

    const perPage = Math.max(1, Math.ceil(readableChunks.length / estPages));
    const slides: ExtractedSlide[] = Array.from({ length: estPages }, (_, idx) => {
      const slice = readableChunks.slice(idx * perPage, (idx + 1) * perPage).join('\n');
      const wc = slice ? slice.split(/\s+/).filter(Boolean).length : 55;
      return {
        pageNumber: idx + 1,
        title: extractTitleFromSlideText(slice, idx + 1, lang),
        text: slice,
        wordCount: Math.max(25, wc),
        hasDiagramOrTable: VISUAL_PATTERNS.some((rx) => rx.test(slice)),
      };
    });

    return {
      fileName: file.name,
      lectureName: cleanFileNameToTitle(file.name),
      slides,
      mediaCount: Math.round(estPages * 0.3),
    };
  }
}

async function extractPlainTextDocument(file: File, lang: AppLang): Promise<ExtractedLectureDocument> {
  const raw = await file.text();
  const normalized = raw.trim();

  // Split by explicit Slide/Page markers or Markdown headings if present
  const explicitSplits = normalized
    .split(/(?=(?:^|\n)(?:#{1,3}\s+|slide\s+\d+|page\s+\d+|شريحة\s+\d+|صفحة\s+\d+|---+\n))/i)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  let chunks: string[];
  if (explicitSplits.length >= 2) {
    chunks = explicitSplits;
  } else {
    const paragraphs = normalized.split(/\n{2,}/).filter((p) => p.trim().length > 0);
    chunks = [];
    let acc: string[] = [];
    let wc = 0;
    for (const p of paragraphs) {
      const pw = p.split(/\s+/).filter(Boolean).length;
      if (wc > 150 && acc.length > 0) {
        chunks.push(acc.join('\n\n'));
        acc = [];
        wc = 0;
      }
      acc.push(p);
      wc += pw;
    }
    if (acc.length > 0) chunks.push(acc.join('\n\n'));
  }

  const slides: ExtractedSlide[] = (chunks.length > 0 ? chunks : [normalized || file.name]).map(
    (text, idx) => ({
      pageNumber: idx + 1,
      title: extractTitleFromSlideText(text, idx + 1, lang),
      text,
      wordCount: text.split(/\s+/).filter(Boolean).length,
      hasDiagramOrTable: VISUAL_PATTERNS.some((rx) => rx.test(text)),
    })
  );

  return {
    fileName: file.name,
    lectureName: cleanFileNameToTitle(file.name),
    slides,
    mediaCount: slides.filter((s) => s.hasDiagramOrTable).length,
  };
}

export async function extractLectureFile(file: File, lang: AppLang): Promise<ExtractedLectureDocument> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.pptx')) return extractPptxDocument(file, lang);
  if (lower.endsWith('.docx')) return extractDocxDocument(file, lang);
  if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
    return extractPdfDocument(file, lang);
  }
  return extractPlainTextDocument(file, lang);
}

function clampScore(val: number): number {
  return Math.max(1, Math.min(5, Math.round(val)));
}

function scoreToDifficulty(avgScore: number): MedicalDifficulty {
  if (avgScore >= 4.1) return 'Very Hard';
  if (avgScore >= 3.2) return 'Hard';
  if (avgScore >= 2.2) return 'Moderate';
  return 'Easy';
}

function buildCheckpointRecallQuestions(
  title: string,
  topics: string[],
  mechanisms: string[],
  drugs: string[],
  clinical: string[],
  lang: AppLang
): string[] {
  const mainTopic = topics[0] || title;
  const secondTopic = topics[1] || title;

  if (lang === 'ar') {
    const q1 =
      mechanisms.length > 0
        ? `بدون ما تبص في السلايدز: اشرح آلية (${mechanisms.slice(0, 2).join(' / ')}) في «${mainTopic}» خطوة بخطوة؟`
        : `بدون ما تبص في الملخص: إيه الفكرة الجوهرية في «${mainTopic}» وازاي بتربطها بـ «${secondTopic}»؟`;
    const q2 =
      drugs.length > 0
        ? `اذكر تصنيف أو أهم أثر جانبي / مانع استعمال متعلق بـ (${drugs.slice(0, 2).join(' / ')}) وتطبيق إكلينيكي واحد عليه؟`
        : clinical.length > 0
          ? `لو جالك مريض بحالة مرتبطة بـ (${clinical.slice(0, 2).join(' / ')})، إزاي المفهوم ده يفسر الأعراض أو يحدد القرار الإكلينيكي؟`
          : `اذكر مثالاً عملياً أو سؤال MCQ واحد يثبت إنك فاهم «${title}» مش بس حافظه؟`;
    return [q1, q2];
  }

  const q1 =
    mechanisms.length > 0
      ? `Without looking at your notes, trace the step-by-step mechanism involving ${mechanisms.slice(0, 2).join(' & ')} in "${mainTopic}".`
      : `In your own words (closed book), explain the core concept of "${mainTopic}" and how it connects to "${secondTopic}".`;
  const q2 =
    drugs.length > 0
      ? `Recall the class, key adverse effect, or contraindication for ${drugs.slice(0, 2).join(' / ')} and give one clinical use.`
      : clinical.length > 0
        ? `Apply this to a patient presenting with ${clinical.slice(0, 2).join(' / ')}: how does this physiology/pathology explain the clinical picture?`
        : `Write or speak one clinical correlation or compare two closely related concepts in "${title}" from memory.`;
  return [q1, q2];
}

/**
 * Analyzes a single extracted lecture following Phases 1, 2, 3, and 5 of the
 * Medical Course Time Planning & Study Breakdown Master Prompt.
 */
function analyzeSingleLecture(
  doc: ExtractedLectureDocument,
  lectureIdx: number,
  lang: AppLang
): LectureAnalysis {
  const allText = doc.slides.map((s) => s.text).join('\n');
  const slidesCount = Math.max(1, doc.slides.length);
  const wordCount = Math.max(
    slidesCount * 20,
    doc.slides.reduce((sum, s) => sum + s.wordCount, 0)
  );
  const avgWordsPerSlide = Math.round(wordCount / slidesCount);

  // Phase 1: Deep content signal inspection
  const mechanisms = countUniqueMatches(allText, MECHANISM_PATTERNS);
  const drugsOrClasses = countUniqueMatches(allText, PHARMA_MEMORY_PATTERNS);
  const clinicalTerms = countUniqueMatches(allText, CLINICAL_PATTERNS);
  const confusingPoints = countUniqueMatches(allText, CONFUSING_PATTERNS);
  const integrationTerms = countUniqueMatches(allText, INTEGRATION_PATTERNS);
  const diagramsCount = Math.max(
    doc.mediaCount,
    doc.slides.filter((s) => s.hasDiagramOrTable).length
  );

  // Phase 5: Content-Based 7-Factor Workload Scoring (1–5) — NEVER fixed minutes per slide!
  const contentDensity = clampScore(
    avgWordsPerSlide >= 140 ? 5 : avgWordsPerSlide >= 95 ? 4 : avgWordsPerSlide >= 60 ? 3 : avgWordsPerSlide >= 32 ? 2 : 1
  );
  const mechanismComplexity = clampScore(
    1 + Math.min(4, mechanisms.length / Math.max(2, slidesCount * 0.14))
  );
  const memorizationBurden = clampScore(
    1 + Math.min(4, drugsOrClasses.length / Math.max(2, slidesCount * 0.12))
  );
  const clinicalApplication = clampScore(
    1 + Math.min(4, clinicalTerms.length / Math.max(2, slidesCount * 0.15))
  );
  const integrationDifficulty = clampScore(
    1 + Math.min(4, integrationTerms.length / Math.max(2, slidesCount * 0.16))
  );
  const conceptualDifficulty = clampScore(
    (mechanismComplexity * 0.45 +
      integrationDifficulty * 0.3 +
      (confusingPoints.length >= 3 ? 4.5 : confusingPoints.length >= 1 ? 3 : 2) * 0.25)
  );
  const activeRecallLoad = clampScore(
    (memorizationBurden * 0.45 + clinicalApplication * 0.35 + conceptualDifficulty * 0.2)
  );

  const factors: LectureComplexityFactors = {
    conceptualDifficulty,
    contentDensity,
    mechanismComplexity,
    memorizationBurden,
    clinicalApplication,
    activeRecallLoad,
    integrationDifficulty,
  };

  const avgFactor =
    (factors.conceptualDifficulty +
      factors.contentDensity +
      factors.mechanismComplexity +
      factors.memorizationBurden +
      factors.clinicalApplication +
      factors.activeRecallLoad +
      factors.integrationDifficulty) /
    7;

  const difficulty = scoreToDifficulty(avgFactor);
  const priority: MedicalPriority =
    difficulty === 'Very Hard' || (difficulty === 'Hard' && clinicalApplication >= 3)
      ? 'High'
      : difficulty === 'Hard' || difficulty === 'Moderate'
        ? 'Medium'
        : 'Standard';

  // Phase 2: Realistic content-based study time breakdown (includes all 8 active learning components, excludes breaks)
  // Notice: Driven primarily by actual words, conceptual load, mechanisms, memorization, and clinical cases — NOT slide count alone!
  const baseReadingUnits = wordCount / 115; // realistic comprehension units, not skimming
  const densityMultiplier = 0.72 + contentDensity * 0.14;
  const explanationMin = Math.max(12, Math.round(baseReadingUnits * 1.45 * densityMultiplier));
  const mechanismsMin = Math.max(
    4,
    Math.round(mechanisms.length * 1.6 + mechanismComplexity * 4.5)
  );
  const diagramsMin = Math.max(
    3,
    Math.round(diagramsCount * 1.8 + (integrationDifficulty >= 3 ? 6 : 2))
  );
  const clinicalMin = Math.max(
    4,
    Math.round(clinicalTerms.length * 1.4 + clinicalApplication * 3.8)
  );
  const confusingMin = Math.max(
    3,
    Math.round(confusingPoints.length * 2.2 + conceptualDifficulty * 2.2)
  );
  const recallPracticeMin = Math.max(
    8,
    Math.round((explanationMin + mechanismsMin) * (0.24 + activeRecallLoad * 0.04))
  );
  const consolidationMin = Math.max(
    5,
    Math.round((explanationMin + recallPracticeMin) * 0.14)
  );

  const timeBreakdown: LectureTimeBreakdown = {
    explanationMin,
    mechanismsMin,
    diagramsMin,
    clinicalMin,
    confusingMin,
    recallPracticeMin,
    consolidationMin,
  };

  const rawTotalMinutes =
    explanationMin +
    mechanismsMin +
    diagramsMin +
    clinicalMin +
    confusingMin +
    recallPracticeMin +
    consolidationMin;

  // Phase 3: Logical Topic-Driven Checkpoints (clustered by cognitive load & topic flow, NOT fixed slide count!)
  const targetSessionMinutes = difficulty === 'Very Hard' ? 28 : difficulty === 'Hard' ? 32 : 35;
  const desiredCheckpointCount = Math.max(
    2,
    Math.min(Math.min(slidesCount, 8), Math.round(rawTotalMinutes / targetSessionMinutes))
  );

  // Score cognitive weight of each individual slide so dense slides get smaller ranges & light slides group naturally
  const slideWeights = doc.slides.map((s) => {
    const mHits = countUniqueMatches(s.text, MECHANISM_PATTERNS).length;
    const pHits = countUniqueMatches(s.text, PHARMA_MEMORY_PATTERNS).length;
    const cHits = countUniqueMatches(s.text, CLINICAL_PATTERNS).length;
    return Math.max(1, s.wordCount / 35 + mHits * 1.5 + pHits * 1.4 + cHits * 1.2 + (s.hasDiagramOrTable ? 1 : 0));
  });
  const totalWeight = slideWeights.reduce((a, b) => a + b, 0) || 1;
  const targetWeightPerCheckpoint = totalWeight / desiredCheckpointCount;

  const checkpointSlideGroups: ExtractedSlide[][] = [];
  let currentGroup: ExtractedSlide[] = [];
  let currentGroupWeight = 0;

  for (let i = 0; i < doc.slides.length; i++) {
    currentGroup.push(doc.slides[i]);
    currentGroupWeight += slideWeights[i];

    const remainingSlides = doc.slides.length - 1 - i;
    const remainingGroupsNeeded = desiredCheckpointCount - checkpointSlideGroups.length - 1;
    const isMajorHeadingNext =
      i + 1 < doc.slides.length &&
      doc.slides[i + 1].wordCount < 45 &&
      doc.slides[i + 1].title.length >= 6;

    const shouldSplit =
      remainingGroupsNeeded > 0 &&
      remainingSlides >= remainingGroupsNeeded &&
      (currentGroupWeight >= targetWeightPerCheckpoint * 0.92 ||
        (isMajorHeadingNext && currentGroupWeight >= targetWeightPerCheckpoint * 0.65));

    if (shouldSplit) {
      checkpointSlideGroups.push(currentGroup);
      currentGroup = [];
      currentGroupWeight = 0;
    }
  }
  if (currentGroup.length > 0) {
    checkpointSlideGroups.push(currentGroup);
  }

  // Build each checkpoint with consistent minutes summing EXACTLY to estimatedTotalMinutes!
  const groupWeights = checkpointSlideGroups.map((grp) =>
    grp.reduce((sum, sl) => sum + slideWeights[sl.pageNumber - 1], 0)
  );
  const sumGroupWeights = groupWeights.reduce((a, b) => a + b, 0) || 1;

  const checkpoints: CourseCheckpoint[] = checkpointSlideGroups.map((grp, idx) => {
    const startSlide = grp[0].pageNumber;
    const endSlide = grp[grp.length - 1].pageNumber;
    const grpText = grp.map((s) => s.text).join('\n');
    const grpMechs = countUniqueMatches(grpText, MECHANISM_PATTERNS);
    const grpDrugs = countUniqueMatches(grpText, PHARMA_MEMORY_PATTERNS);
    const grpClin = countUniqueMatches(grpText, CLINICAL_PATTERNS);

    const distinctTopics = Array.from(
      new Set(grp.map((s) => s.title).filter((t) => t && t.length >= 4))
    ).slice(0, 4);

    const cpTitle =
      distinctTopics[0] ||
      (lang === 'ar' ? `المحطة ${idx + 1}: جزء أساسي من المحاضرة` : `Checkpoint ${idx + 1}: Core Module`);

    const proportionalMin = Math.max(
      15,
      Math.round((groupWeights[idx] / sumGroupWeights) * rawTotalMinutes)
    );
    const cpComplexityScore =
      (avgFactor + (grpMechs.length >= 2 ? 0.6 : 0) + (grpDrugs.length >= 2 ? 0.5 : 0)) / 1.15;
    const cpDifficulty = scoreToDifficulty(cpComplexityScore);

    const slidesRange =
      startSlide === endSlide
        ? lang === 'ar'
          ? `صفحة/شريحة ${startSlide}`
          : `Slide ${startSlide}`
        : lang === 'ar'
          ? `الشرائح ${startSlide}–${endSlide}`
          : `Slides ${startSlide}–${endSlide}`;

    const learningOutcome =
      lang === 'ar'
        ? `فهم وشرح «${cpTitle}» بدون النظر للشرائح، وربط ${
            grpMechs.length > 0
              ? `الآليات (${grpMechs.slice(0, 2).join('، ')})`
              : grpDrugs.length > 0
                ? `التصنيفات الدوائية (${grpDrugs.slice(0, 2).join('، ')})`
                : 'المفاهيم الأساسية'
          } بالتطبيق الإكلينيكي وحل أسئلة الاسترجاع النشط.`
        : `Explain "${cpTitle}" closed-book, connect ${
            grpMechs.length > 0
              ? `key mechanisms (${grpMechs.slice(0, 2).join(', ')})`
              : grpDrugs.length > 0
                ? `drug classifications (${grpDrugs.slice(0, 2).join(', ')})`
                : 'core principles'
          } to clinical reasoning, and pass active recall verification.`;

    return {
      id: `cp-${Date.now()}-${lectureIdx}-${idx}`,
      number: idx + 1,
      title: cpTitle,
      topics: distinctTopics.length > 0 ? distinctTopics : [cpTitle],
      slidesRange,
      estimatedMinutes: proportionalMin,
      difficulty: cpDifficulty,
      learningOutcome,
      recallQuestions: buildCheckpointRecallQuestions(
        cpTitle,
        distinctTopics,
        grpMechs,
        grpDrugs,
        grpClin,
        lang
      ),
      completed: false,
      sourceExcerpt: grpText.replace(/\s+/g, ' ').trim().slice(0, 2200),
    };
  });

  // Ensure exact mathematical consistency: Lecture total === sum of its checkpoints!
  const exactLectureMinutes = checkpoints.reduce((sum, cp) => sum + cp.estimatedMinutes, 0);

  const reasonForEstimate =
    lang === 'ar'
      ? `تم التقدير بناءً على كثافة المحتوى الفعلية (${wordCount} كلمة بمعدل ${avgWordsPerSlide} كلمة/شريحة) وليس عدد الشرائح فقط: رصدنا ${mechanisms.length} إشارات لآليات/مسارات، ${drugsOrClasses.length} عناصر حفظ دوائي/تصنيفات، ${clinicalTerms.length} تطبيقات إكلينيكية، و${diagramsCount} شرائح برسومات أو جداول — شاملة وقت الشرح والفهم والاسترجاع النشط والـ MCQs.`
      : `Estimated from real content load (${wordCount} words, ~${avgWordsPerSlide} words/slide — not slide count alone): detected ${mechanisms.length} mechanism/pathway cues, ${drugsOrClasses.length} pharmacology/memorization items, ${clinicalTerms.length} clinical correlations, and ${diagramsCount} visual/diagram slides, including active recall & MCQs.`;

  const suggestedBreakPlan =
    exactLectureMinutes >= 90
      ? lang === 'ar'
        ? 'استراحة منفصلة مقترحة (خارج وقت المذاكرة): 5–10 دقائق بعد كل Checkpoint، واستراحة أطول 15 دقيقة في منتصف المحاضرة.'
        : 'Suggested breaks (excluded from learning estimate): 5–10m after each checkpoint, plus a 15m reset mid-lecture.'
      : lang === 'ar'
        ? 'استراحة منفصلة مقترحة (خارج وقت المذاكرة): 5 دقائق راحة حقيقية بدون موبايل بين كل Checkpoint والتاني.'
        : 'Suggested breaks (excluded from learning estimate): 5m phone-free reset between checkpoints.';

  return {
    id: `lec-${Date.now()}-${lectureIdx}`,
    fileName: doc.fileName,
    lectureName: doc.lectureName,
    slidesCount,
    wordCount,
    avgWordsPerSlide,
    difficulty,
    priority,
    estimatedTotalMinutes: exactLectureMinutes,
    timeBreakdown,
    suggestedBreakPlan,
    factors,
    reasonForEstimate,
    detectedSignals: {
      mechanisms: mechanisms.slice(0, 8),
      drugsOrClasses: drugsOrClasses.slice(0, 8),
      clinicalTerms: clinicalTerms.slice(0, 8),
      confusingPoints: confusingPoints.slice(0, 6),
      diagramsCount,
    },
    checkpoints,
  };
}

export function recalculateRoadmapTotals(lectures: LectureAnalysis[]): MedicalCourseRoadmap['totals'] {
  const totalLectures = lectures.length;
  const totalSlides = lectures.reduce((sum, l) => sum + l.slidesCount, 0);
  const totalCheckpoints = lectures.reduce((sum, l) => sum + l.checkpoints.length, 0);
  const totalEstimatedMinutes = lectures.reduce((sum, l) => sum + l.estimatedTotalMinutes, 0);
  const avgMinutesPerLecture = totalLectures > 0 ? Math.round(totalEstimatedMinutes / totalLectures) : 0;
  const avgMinutesPerCheckpoint =
    totalCheckpoints > 0 ? Math.round(totalEstimatedMinutes / totalCheckpoints) : 0;

  return {
    totalLectures,
    totalSlides,
    totalCheckpoints,
    totalEstimatedMinutes,
    avgMinutesPerLecture,
    avgMinutesPerCheckpoint,
  };
}

/**
 * Full 7-Phase Medical Course Time Planning & Study Breakdown Analyzer.
 * Inspects EVERY uploaded lecture file FIRST and builds a mathematically consistent roadmap
 * BEFORE teaching begins. Works 100% online and offline!
 */
export async function analyzeMedicalCourseFiles(
  files: File[],
  lang: AppLang,
  customCourseTitle?: string
): Promise<MedicalCourseRoadmap> {
  const docs: ExtractedLectureDocument[] = [];
  for (const file of files) {
    const extracted = await extractLectureFile(file, lang);
    docs.push(extracted);
  }

  const lectures = docs.map((doc, idx) => analyzeSingleLecture(doc, idx, lang));
  const totals = recalculateRoadmapTotals(lectures);

  const courseTitle =
    customCourseTitle?.trim() ||
    (lectures.length === 1
      ? lectures[0].lectureName
      : lang === 'ar'
        ? `خريطة مذاكرة الكورس (${lectures.length} محاضرات)`
        : `Medical Course Roadmap (${lectures.length} Lectures)`);

  return {
    id: `roadmap-${Date.now()}`,
    courseTitle,
    createdAt: new Date().toISOString(),
    lectures,
    totals,
  };
}

/**
 * Phase 6 & Phase 7:
 * Marks a checkpoint complete ONLY after active recall verification AND adaptively
 * recalibrates remaining checkpoint time estimates if the student found it faster or harder!
 */
export function completeCheckpointWithAdaptiveRecalibration(
  roadmap: MedicalCourseRoadmap,
  lectureId: string,
  checkpointId: string,
  recallAnswer: string,
  pacingFeedback: 'faster' | 'as_expected' | 'harder',
  verificationMeta?: { score?: number; feedback?: string }
): MedicalCourseRoadmap {
  const multiplier =
    pacingFeedback === 'faster' ? 0.85 : pacingFeedback === 'harder' ? 1.2 : 1;

  const nextLectures = roadmap.lectures.map((lec) => {
    if (lec.id !== lectureId) return lec;
    const nextCheckpoints = lec.checkpoints.map((cp) => {
      if (cp.id === checkpointId) {
        return {
          ...cp,
          completed: true,
          recallAnswer: recallAnswer.trim(),
          recallScore: verificationMeta?.score,
          recallFeedback: verificationMeta?.feedback,
          pacingFeedback,
        };
      }
      if (!cp.completed && multiplier !== 1) {
        return {
          ...cp,
          estimatedMinutes: Math.max(10, Math.round(cp.estimatedMinutes * multiplier)),
        };
      }
      return cp;
    });
    const nextTotalMin = nextCheckpoints.reduce((sum, cp) => sum + cp.estimatedMinutes, 0);
    return {
      ...lec,
      checkpoints: nextCheckpoints,
      estimatedTotalMinutes: nextTotalMin,
    };
  });

  return {
    ...roadmap,
    lectures: nextLectures,
    totals: recalculateRoadmapTotals(nextLectures),
  };
}


export interface RecallVerificationResult {
  passed: boolean;
  score: number;
  feedback: string;
  missingPoints: string[];
  mode: 'ai' | 'offline_heuristic';
}

function tokenizeMeaningfulWords(text: string): string[] {
  const stopWords = new Set([
    'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'into', 'about', 'what', 'when',
    'على', 'من', 'في', 'إلى', 'الى', 'عن', 'هذا', 'هذه', 'التي', 'الذي', 'انه', 'عشان', 'يعني', 'اللي',
  ]);
  return (text.toLowerCase().match(/[a-z\u0600-\u06FF]{3,}/g) || []).filter(
    (w) => !stopWords.has(w)
  );
}

/**
 * Real Active Recall Verifier:
 * - Online: grades closed-book recall against the actual extracted slide content via Gemini.
 * - Offline: rejects gibberish / random digits / trivial filler and checks real concept overlap against the checkpoint's slide text.
 */
export async function verifyCheckpointRecall(
  checkpoint: CourseCheckpoint,
  studentAnswer: string,
  lang: AppLang,
  aiEngine: AiEngineMode = 'gemini'
): Promise<RecallVerificationResult> {
  const cleaned = studentAnswer.trim();

  // Instant anti-gibberish guard (blocks "123456", "aaaaaa", tiny non-answers)
  const words = tokenizeMeaningfulWords(cleaned);
  const uniqueWords = new Set(words);
  if (cleaned.length < 15 || uniqueWords.size < 3 || /^[\d\s.,!؟?_-]+$/.test(cleaned)) {
    return {
      passed: false,
      score: 10,
      feedback:
        lang === 'ar'
          ? 'الإجابة قصيرة جداً أو غير واضحة — اكتب على الأقل جملة مفهومة تشرح فيها الفكرة الأساسية من ذاكرتك.'
          : 'Too short or unclear — write at least one clear sentence explaining the core concept from memory.',
      missingPoints: checkpoint.topics.slice(0, 2),
      mode: 'offline_heuristic',
    };
  }

  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  if (isOnline && aiEngine !== 'offline' && typeof fetch === 'function') {
    try {
      const resp = await authenticatedApiFetch('/api/ai/verify-recall', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(18_000),
        body: JSON.stringify({
          checkpointTitle: checkpoint.title,
          recallQuestions: checkpoint.recallQuestions,
          sourceExcerpt: checkpoint.sourceExcerpt || '',
          studentAnswer: cleaned,
          lang,
          enginePreference: aiEngine,
        }),
      });
      if (resp.ok) {
        const json = (await resp.json()) as {
          data?: {
            passed?: boolean;
            score?: number;
            feedback?: string;
            missingPoints?: string[];
          };
        };
        const d = json?.data;
        if (d && typeof d.passed === 'boolean') {
          return {
            passed: d.passed,
            score: Math.max(0, Math.min(100, Number(d.score) || (d.passed ? 75 : 35))),
            feedback:
              d.feedback ||
              (d.passed
                ? lang === 'ar'
                  ? 'ممتاز! إثبات فهم حقيقي.'
                  : 'Great closed-book recall!'
                : lang === 'ar'
                  ? 'قريب جداً — راجع النقاط الناقصة وجرّب تاني.'
                  : 'Close — review the missing points and try once more.'),
            missingPoints: Array.isArray(d.missingPoints) ? d.missingPoints.map(String).slice(0, 3) : [],
            mode: 'ai',
          };
        }
      }
    } catch {
      // Fall through to offline concept overlap verifier
    }
  }

  // Offline Concept Overlap Verifier against actual checkpoint slide text + topics
  const referenceText = `${checkpoint.title} ${checkpoint.topics.join(' ')} ${checkpoint.sourceExcerpt || ''}`;
  const refTokens = new Set(tokenizeMeaningfulWords(referenceText));
  let hits = 0;
  for (const w of uniqueWords) {
    if (refTokens.has(w)) hits++;
  }
  const hasSubstantiveExplanation = uniqueWords.size >= 8;
  const passed = hits >= 2 || (hits >= 1 && hasSubstantiveExplanation);
  const score = passed
    ? Math.min(95, 62 + hits * 8)
    : Math.min(45, 20 + hits * 15);

  return {
    passed,
    score,
    feedback: passed
      ? lang === 'ar'
        ? `ممتاز (تحقق محلي أوفلاين · ${score}%) — ذكرت مفاهيم حقيقية مرتبطة بالمحطة!`
        : `Solid recall (offline check · ${score}%) — you connected real concepts from this checkpoint.`
      : lang === 'ar'
        ? 'إجابتك لم تربط بعد بالمفاهيم الأساسية في هذه المحطة — اذكر على الأقل مصطلحين أو آلية أساسية من الشرائح.'
        : 'Your answer does not connect to the core concepts of this checkpoint yet — mention at least 2 key terms or mechanisms from the slides.',
    missingPoints: passed ? [] : checkpoint.topics.slice(0, 2),
    mode: 'offline_heuristic',
  };
}

export function formatMinutesAsHoursLabel(minutes: number, lang: AppLang): string {
  const hrs = Math.floor(minutes / 60);
  const rem = minutes % 60;
  if (hrs === 0) return lang === 'ar' ? `${rem} د` : `${rem}m`;
  if (rem === 0) return lang === 'ar' ? `${hrs} س` : `${hrs}h`;
  return lang === 'ar' ? `${hrs} س ${rem} د` : `${hrs}h ${rem}m`;
}
