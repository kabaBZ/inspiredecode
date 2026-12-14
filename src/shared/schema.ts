import { z } from 'zod';
import { BLUEPRINT_VERSION } from './constants';
import type { Blueprint } from './domain';

const requiredText = z.string().trim().min(1, '请填写内容');
const percentage = z.number().min(0).max(100);

const noteStatsSchema = z.object({
  likes: z.number().optional(),
  collects: z.number().optional(),
  comments: z.number().optional(),
  shares: z.number().optional(),
});

const gridInfoSchema = z.object({
  subjectTopPct: percentage.optional(),
  subjectHeightPct: percentage.optional(),
  textBlocks: z.array(z.string()).optional(),
});

const carouselItemSchema = z.object({
  index: z.int().positive(),
  role: requiredText,
  composition: requiredText,
  grid: gridInfoSchema,
  onImageText: z.string(),
  promptZh: requiredText,
  negative: z.string(),
  layout: requiredText,
});

const diagnosisSchema = z.object({
  hook: requiredText,
  audience: requiredText,
  emotion: requiredText,
  whyItWorks: requiredText,
  commentBait: requiredText,
});

const noteCopySchema = z.object({
  title: requiredText,
  body: requiredText,
  hashtags: z.array(z.string()),
});

export const BlueprintSchema: z.ZodType<Blueprint> = z.object({
  version: z.literal(BLUEPRINT_VERSION),
  sample: z.object({
    platform: z.literal('xiaohongshu'),
    url: z.string(),
    imageCount: z.int().positive(),
    tags: z.array(z.string()),
    stats: noteStatsSchema,
  }),
  diagnosis: diagnosisSchema,
  carousel: z.array(carouselItemSchema).min(1).refine(
    items => items.every((item, index) => item.index === index + 1),
    '轮播编号必须从 1 开始连续递增',
  ),
  copy: noteCopySchema,
  execution: z.array(requiredText).min(1),
}).refine(data => data.carousel.length === data.sample.imageCount, {
  path: ['carousel'],
  message: '轮播数量须与图片数量一致',
});
