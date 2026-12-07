import type {TrendJob} from './trend-print.mjs';
export type MissionProtocol={trends?:TrendJob;schema:1;profile:string;source:'synthetic-training';id:string;missionId:string;number:string;startedIso:string;printedIso:string;patient:string;entries:{iso:string;label:string;detail:string}[]};
export function validMissionProtocol(j:unknown):j is MissionProtocol;
export function protocolPlan(j:MissionProtocol):{widthMm:number;heightMm:number;pages:number};
export function protocolHtml(j:MissionProtocol):string;
export const MISSION_PROTOCOL_PROFILE:string;
