import type {PressureStrip} from '../src/ibd.ts';
export const IBD_PDF_PROFILE:string;
export function validateIbdStrip(r:unknown):r is PressureStrip;
export function ibdPrintPlan(r:PressureStrip):{widthMm:number;heightMm:106;pages:number;secondsPerPage:10;rate:100};
export function ibdPrintSvg(r:PressureStrip,page?:number):string;
export function ibdPrintHtml(r:PressureStrip):string;
