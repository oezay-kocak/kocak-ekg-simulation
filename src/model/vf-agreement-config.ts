// Greedy union of at most3 source-balanced, zero-new-FP selection rules.
export interface VfAgreementRule {offsets:number[];coreSupport:number;periodicityMax:number;threshold:number;maxNegative:number}
export const vfAgreementRules: VfAgreementRule[] = [{"offsets":[0,8],"coreSupport":0.75,"periodicityMax":1,"threshold":0.5,"maxNegative":0},{"offsets":[0,4,8],"coreSupport":0.55,"periodicityMax":0.65,"threshold":0.5,"maxNegative":0}];
