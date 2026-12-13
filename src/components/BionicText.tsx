import React from 'react';

interface BionicTextProps {
  text: string;
  enabled?: boolean;
  className?: string;
}

// Arabic characters that do NOT connect to the following character
const ARABIC_NON_CONNECTING = new Set([
  'ا', 'أ', 'إ', 'آ', 'د', 'ذ', 'ر', 'ز', 'و', 'ؤ', 'ة', 'ى', 'ء',
]);

function isArabicChar(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return code >= 0x0600 && code <= 0x06ff;
}

function splitWordForBionic(word: string): { head: string; tail: string } {
  const chars = Array.from(word);
  if (chars.length <= 1) {
    return { head: word, tail: '' };
  }
  const splitIndex = Math.max(1, Math.ceil(chars.length * 0.44));
  const headChars = chars.slice(0, splitIndex);
  const tailChars = chars.slice(splitIndex);

  const lastHeadChar = headChars[headChars.length - 1];
  const firstTailChar = tailChars[0];

  // Preserve cursive Arabic letter joining across the bold/regular boundary using ZWJ
  if (
    lastHeadChar &&
    firstTailChar &&
    isArabicChar(lastHeadChar) &&
    isArabicChar(firstTailChar) &&
    !ARABIC_NON_CONNECTING.has(lastHeadChar)
  ) {
    return {
      head: `${headChars.join('')}\u200D`,
      tail: `\u200D${tailChars.join('')}`,
    };
  }

  return {
    head: headChars.join(''),
    tail: tailChars.join(''),
  };
}

/**
 * Optional ADHD Bionic Reading renderer (eye-friendly calibrated contrast for both Dark & Light modes).
 * Off by default so users can opt in whenever they prefer it.
 */
export const BionicText: React.FC<BionicTextProps> = ({
  text,
  enabled = false,
  className = '',
}) => {
  if (!enabled || !text) {
    return <span className={className}>{text}</span>;
  }

  const tokens = text.split(/(\s+)/);

  return (
    <span className={className}>
      {tokens.map((token, idx) => {
        if (!token || /^\s+$/.test(token)) {
          return <React.Fragment key={idx}>{token}</React.Fragment>;
        }
        if (/^[0-9٠-٩.,:%/+-]+$/.test(token)) {
          return (
            <strong key={idx} className="font-bold">
              {token}
            </strong>
          );
        }
        const { head, tail } = splitWordForBionic(token);
        return (
          <React.Fragment key={idx}>
            <strong className="font-bold">{head}</strong>
            {tail ? <span className="font-normal opacity-75">{tail}</span> : null}
          </React.Fragment>
        );
      })}
    </span>
  );
};
