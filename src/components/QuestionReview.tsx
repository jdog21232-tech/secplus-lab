// One question with all four rationales: why the key is right and why each distractor is wrong.
import { Check, X } from 'lucide-react';
import type { Question } from '../types';

const LETTERS = ['A', 'B', 'C', 'D'];

export default function QuestionReview({ question, optionOrder, chosen }: { question: Question; optionOrder: number[]; chosen: number | null }) {
  return (
    <ul className="space-y-2">
      {optionOrder.map((orig, pos) => {
        const isKey = orig === question.answer;
        const isChosen = chosen === orig;
        return (
          <li key={orig} className={`rounded-lg border px-3 py-2.5 ${isKey ? 'border-accent/60 bg-accent/10' : isChosen ? 'border-red-500/60 bg-red-950/30' : 'border-ink-700 bg-ink-950/40'}`}>
            <p className="flex items-start gap-2 text-sm text-white">
              <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[11px] ${isKey ? 'bg-accent text-ink-950' : isChosen ? 'bg-red-500 text-white' : 'bg-ink-700 text-gray-300'}`}>
                {isKey ? <Check size={12} strokeWidth={3} aria-label="Correct answer" /> : isChosen ? <X size={12} strokeWidth={3} aria-label="Your answer, incorrect" /> : LETTERS[pos]}
              </span>
              <span className="min-w-0">
                {question.options[orig]}
                {isChosen && <span className="ml-2 font-mono text-[10px] uppercase tracking-wider text-gray-400">your answer</span>}
              </span>
            </p>
            <p className={`ml-7 mt-1 text-[13px] leading-relaxed ${isKey ? 'text-emerald-100' : 'text-gray-300'}`}>
              <span className="font-semibold">{isKey ? 'Why it is right: ' : 'Why it is wrong: '}</span>
              {question.rationales[orig]}
            </p>
          </li>
        );
      })}
    </ul>
  );
}
