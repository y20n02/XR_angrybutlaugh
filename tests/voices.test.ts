import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync,statSync} from "node:fs";
test("each opening line has its own MP3",()=>{
 const read=p=>readFileSync(p,"utf8");
 const code=read("src/game/GameScreen.tsx");
 const data=JSON.parse(read("src/locales/ko.json"));
 let n=0;
 for(const [id,stage] of Object.entries(data.scenarios)){
 const list=code.split('const ROUND_VOICE_FOLDERS')[1].split('};')[0].split(id+': ')[1].split(']')[0]+']';
 const folders=JSON.parse(list);
 stage.levels.forEach((level,i)=>level.rounds.forEach((round,j)=>{
 assert(round.taunt);
 const file='public/round-opening-tts/'+id+'/'+folders[i]+'/'+id+'_l0'+(i+1)+'_r'+String(j+1).padStart(2,'0')+'.mp3';
 assert(statSync(file).size>1000,file);n++;
 }));
 }
 assert.equal(n,36);
});
