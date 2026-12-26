import type { Question } from '../../types';
import { d1Questions } from './d1';
import { d2Questions } from './d2';
import { d3Questions } from './d3';
import { d4Questions } from './d4';
import { d5Questions } from './d5';

/** The full exam bank: 110 original questions, enough for a 90-question exam at blueprint weights. */
export const questions: Question[] = [...d1Questions, ...d2Questions, ...d3Questions, ...d4Questions, ...d5Questions];

export const questionById = new Map(questions.map((q) => [q.id, q]));
