import type { ClassroomLessonTemplate } from './lesson-types.js';
import { MATH_CLASSROOM_LESSONS } from './lessons-math.js';
import { HUMANITIES_CLASSROOM_LESSONS } from './lessons-humanities.js';
import { STEM_CLASSROOM_LESSONS } from './lessons-stem.js';

export type { ClassroomLessonTemplate, LessonStepTemplate } from './lesson-types.js';

export const CLASSROOM_LESSON_CATALOG: ReadonlyArray<ClassroomLessonTemplate> = [
  ...MATH_CLASSROOM_LESSONS,
  ...HUMANITIES_CLASSROOM_LESSONS,
  ...STEM_CLASSROOM_LESSONS,
];

export function findLessonTemplate(templateId?: string | null): ClassroomLessonTemplate {
  if (templateId) {
    const exact = CLASSROOM_LESSON_CATALOG.find((t) => t.templateId === templateId);
    if (exact) return exact;
  }
  return CLASSROOM_LESSON_CATALOG[0];
}
