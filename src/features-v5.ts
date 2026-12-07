import {features as original,FEATURE_NAMES as ORIGINAL_NAMES} from './features-v3.ts';
import {vfFeatures,VF_FEATURE_NAMES} from './vf-features.ts';
export const FEATURE_NAMES=[...ORIGINAL_NAMES,...VF_FEATURE_NAMES] as const;
export function features(input:ArrayLike<number>,sampleRate:number):number[]{return [...original(input,sampleRate),...vfFeatures(input,sampleRate)];}
