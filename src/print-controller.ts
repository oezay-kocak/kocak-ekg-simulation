import {defaultPrintSettings,validatePrintSettings,type PrintSettings} from '../electron/ecg-print.mjs';
export class PrintController {
  settings=defaultPrintSettings();state={open:false,field:0,editing:false,draft:defaultPrintSettings()};
  reset(){this.settings=defaultPrintSettings();this.state={open:false,field:0,editing:false,draft:defaultPrintSettings()};}
  set(settings:unknown){if(!validatePrintSettings(settings))return false;this.settings={...settings};return true;}
  open(){this.state={open:true,field:0,editing:false,draft:{...this.settings}};}
  cancel(){this.state.open=false;}
  confirm(){if(!this.state.open)return false;this.settings={...this.state.draft};this.state.open=false;return true;}
  field(){if(this.state.open)this.state.editing=!this.state.editing;}
  rotate(direction:number){if(!this.state.open||!Number.isFinite(direction)||!direction)return;const d=Math.sign(direction),s=this.state;
    if(!s.editing){s.field=(s.field+d+5)%5;return;}
    if(s.field===0)s.draft.speed=s.draft.speed===25?50:25;
    if(s.field===1)s.draft.format=s.draft.format==='2x6'?'4x3':'2x6';
    if(s.field===2)s.draft.duration=Math.max(3,Math.min(10,s.draft.duration+d));
    if(s.field===3)s.draft.order=s.draft.order==='classic'?'cabrera':'classic';
    if(s.field===4)s.draft.copy=!s.draft.copy;
  }
}
