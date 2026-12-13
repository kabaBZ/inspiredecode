import { z } from 'zod';
import { BLUEPRINT_VERSION } from './constants';
import type { Blueprint } from './domain';

const noteStatsSchema = z.object({
  likes: z.number().optional(),
  collects: z.number().optional(),
  comments: z.number().optional(),
  shares: z.number().optional(),
});

const gridInfoSchema = z.object({
  subjectTopPct: z.number().optional(),
  subjectHeightPct: z.number().optional(),
  textBlocks: z.array(z.string()).optional(),
});

const carouselItemSchema = z.object({
  index: z.number(),
  role: z.string(),
  composition: z.string(),
  grid: gridInfoSchema,
  onImageText: z.string(),
  promptZh: z.string(),
  negative: z.string(),
  layout: z.string(),
});

const diagnosisSchema = z.object({
  hook: z.string(),
  audience: z.string(),
  emotion: z.string(),
  whyItWorks: z.string(),
  commentBait: z.string(),
});

const noteCopySchema = z.object({
  title: z.string(),
  body: z.string(),
  hashtags: z.array(z.string()),
});

export const BlueprintSchema: z.ZodType<Blueprint> = z.object({
  version: z.literal(BLUEPRINT_VERSION),
  sample: z.object({
    platform: z.literal('xiaohongshu'),
    url: z.string(),
    imageCount: z.number(),
    tags: z.array(z.string()),
    stats: noteStatsSchema,
  }),
  diagnosis: diagnosisSchema,
  carousel: z.array(carouselItemSchema),
  copy: noteCopySchema,
  execution: z.array(z.string()),
});
