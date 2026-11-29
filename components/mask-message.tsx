"use client";
import {useEffect,useRef,useState} from 'react';
import type {PointerEvent,MouseEvent,KeyboardEvent} from 'react';
export type MaskMessage={id:number;alias:string;body:string;created_at:number;mentions?:string[];reply_id?:number|null;reply_alias?:string|null;reply_body?:string|null;reply_created_at?:number|null};
const date=(n:number)=>new Date(n).toLocaleString('zh-CN',{hour12:false});
function useLongPress(run:()=>void){
 const timer=useRef<ReturnType<typeof setTimeout>|null>(null),point=useRef({x:0,y:0}),fired=useRef(false);
 const cancel=()=>{if(timer.current)clearTimeout(timer.current);timer.current=null;};
 useEffect(()=>cancel,[]);
 return {
  onPointerDown:(e:PointerEvent<HTMLElement>)=>{if(e.button!==0||!e.isPrimary)return;cancel();fired.current=false;point.current={x:e.clientX,y:e.clientY};timer.current=setTimeout(()=>{fired.current=true;run();},550);},
  onPointerMove:(e:PointerEvent<HTMLElement>)=>{if(Math.hypot(e.clientX-point.current.x,e.clientY-point.current.y)>10)cancel();},
  onPointerUp:cancel,onPointerCancel:cancel,onPointerLeave:cancel,
  onContextMenu:(e:MouseEvent<HTMLElement>)=>{e.preventDefault();cancel();fired.current=true;run();},
  consumeClick:()=>{const value=fired.current;fired.current=false;return value;},
 };
}
function MentionText({body,mentions=[]}:{body:string;mentions?:string[]}){
 if(!mentions.length)return <>{body}</>;
 const tokens=mentions.map(x=>'@'+x).sort((a,b)=>b.length-a.length),escape=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
 const parts=body.split(new RegExp('('+tokens.map(escape).join('|')+')','gu'));
 return <>{parts.map((part,i)=>tokens.includes(part)?<mark className="mask-mention" key={i}>{part}</mark>:part)}</>;
}
export function MaskMessageBubble({message:m,ownAlias,onMention,onReply}:{message:MaskMessage;ownAlias:string|null;onMention:(alias:string)=>void;onReply:(message:MaskMessage)=>void}){
 const [menu,setMenu]=useState(false),aliasPress=useLongPress(()=>onMention(m.alias)),bodyPress=useLongPress(()=>setMenu(true));
 const {consumeClick:consumeAlias,...aliasHandlers}=aliasPress,{consumeClick:consumeBody,...bodyHandlers}=bodyPress;
 const mentioned=!!ownAlias&&m.mentions?.includes(ownAlias);
 const openByKey=(e:KeyboardEvent<HTMLDivElement>)=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setMenu(true);}};
 return <article className={mentioned?'mask-message is-mentioned':'mask-message'} id={'mask-message-'+m.id}>
  <header><button type="button" className="mask-alias" aria-label={'艾特 '+m.alias} title="长按名字即可艾特，也可点击" {...aliasHandlers} onClick={e=>{if(consumeAlias()){e.preventDefault();return;}onMention(m.alias);}}>{m.alias}</button><time>{date(m.created_at)}</time>{mentioned&&<small className="mask-mentioned-label">提到了你</small>}</header>
  <div className="mask-bubble-content" {...bodyHandlers} onClick={e=>{if(consumeBody())e.preventDefault();}} onKeyDown={openByKey} tabIndex={0} role="group" aria-label={'消息：'+m.body.slice(0,60)}>
   {m.reply_id&&<blockquote className="mask-quote"><header><strong>{m.reply_alias}</strong>{m.reply_created_at&&<time>{date(m.reply_created_at)}</time>}</header><span>{m.reply_body}</span></blockquote>}
   <p><MentionText body={m.body} mentions={m.mentions}/></p>
  </div>
  {menu&&<div className="mask-message-menu" role="group" aria-label="消息操作"><button type="button" onClick={()=>{onReply(m);setMenu(false);}}>引用这条消息</button><button type="button" onClick={()=>setMenu(false)}>取消</button></div>}
  <button className="mask-reply-shortcut" type="button" onClick={()=>onReply(m)}>引用回复</button>
 </article>;
}
