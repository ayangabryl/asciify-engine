import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import {
  exportStudio,
  exportStudioAnsi,
  exportStudioHtml,
  exportStudioSvg,
  exportStudioText,
} from './export';
import { normalizeStudioSettings } from './model';
const {renderer,create}=vi.hoisted(()=>({renderer:{render:vi.fn(),destroy:vi.fn()},create:vi.fn()}));
vi.mock('./renderer',()=>({createStudioRenderer:(...args:unknown[])=>{create(...args);return renderer;}}));
beforeEach(()=>{
  vi.clearAllMocks();
  vi.stubGlobal('document',{createElement:()=>({dataset:{},toBlob:(done:(b:Blob)=>void)=>done(new Blob(['image'],{type:'image/png'}))})});
});
afterEach(()=>vi.unstubAllGlobals());
it('passes saved curves and noise reduction to the independent export renderer',async()=>{
  const settings=normalizeStudioSettings({color:{denoise:.6,curves:{rgb:[[0,0],[.4,.6],[1,1]],blue:[[0,.1],[1,.8]]}}});
  await exportStudio({frame:()=>({}) as HTMLCanvasElement},settings,{format:'png',width:32,height:24});
  expect(create.mock.calls[0][1]).toEqual(settings);
});
it('passes ordered warps and their edge handling to the export renderer',async()=>{
  const settings=normalizeStudioSettings({warps:[{type:'twirl',amount:.3},{type:'fragment',frequency:9}],warpEdge:'transparent'});
  await exportStudio({frame:()=>({}) as HTMLCanvasElement},settings,{format:'png',width:32,height:24});
  expect(create.mock.calls[0][1]).toEqual(settings);
});
it('exports the selected still with its displayed phase after live speed edits',async()=>{
  const image={} as HTMLCanvasElement;
  const frame=vi.fn(async()=>image);
  const settings=normalizeStudioSettings({motion:{type:'sheen',speed:2}});
  await exportStudio({frame},settings,{format:'png',width:32,height:24,time:10,motionTime:7.25});
  expect(frame).toHaveBeenCalledWith(10,undefined);
  expect(renderer.render).toHaveBeenCalledWith(image,10,32,24,7.25);
  expect(renderer.destroy).toHaveBeenCalledOnce();
});
it('keeps the renderer default phase for existing export callers',async()=>{
  const image={} as HTMLCanvasElement;
  await exportStudio({frame:()=>image},normalizeStudioSettings(),{format:'png',width:32,height:24,time:2});
  expect(renderer.render).toHaveBeenCalledWith(image,2,32,24,undefined);
});
it.each([NaN,Infinity,-1])('rejects invalid motion time %s before invoking a source',async motionTime=>{
  const frame=vi.fn();
  await expect(exportStudio({frame},normalizeStudioSettings(),{format:'png',width:32,height:24,motionTime})).rejects.toThrow('Motion time');
  expect(frame).not.toHaveBeenCalled();
});
it('exports Studio settings to pure Text, ANSI, SVG, and HTML from AsciiPixels',async()=>{
  const w=32,h=16;
  const data=new Uint8Array(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=(y*w+x)*4;
    data[i]=Math.round((x/(w-1))*255);
    data[i+1]=Math.round((y/(h-1))*255);
    data[i+2]=128;
    data[i+3]=255;
  }
  const pixels={data,width:w,height:h};
  const settings=normalizeStudioSettings({charset:'blocks',colorMode:'source',backdrop:{color:'#101012',mode:'solid'}});
  const text=await exportStudioText(pixels,settings,{columns:16});
  expect(text.split('\n').length).toBeGreaterThan(2);
  expect(text).toMatch(/[░▒▓█]/);
  const ansi=await exportStudioAnsi(pixels,settings,{columns:16});
  expect(ansi).toContain('\x1b[38;2;');
  const ansiMono=await exportStudioAnsi(pixels,normalizeStudioSettings({charset:'blocks'}),{columns:16,color:false});
  expect(ansiMono).not.toContain('\x1b[38;2;');
  const svg=await exportStudioSvg(pixels,settings,{columns:16});
  expect(svg).toContain('<svg');
  expect(svg).toContain('#101012');
  const html=await exportStudioHtml(pixels,settings,{columns:16});
  expect(html).toContain('<pre');
});
