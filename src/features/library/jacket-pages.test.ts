import { Image } from 'react-native';
import { jacketPages } from './jacket-pages';
import { loadEpubPage } from '../../content';
import { clearEpubSession } from '../../epub-native';

const mockRelease = jest.fn();
jest.mock('../../library',()=>({
  getChapter:async()=>({format:'epub',localUri:'file:///volume.epub'}),
  acquireChapterLocal:async (chapter:any)=>({chapter,release:mockRelease}),
}));
jest.mock('../../data/smb-reading',()=>({retainSmbChapter:()=>jest.fn()}));
jest.mock('../../epub-native',()=>({clearEpubSession:jest.fn(async()=>undefined)}));
jest.mock('../../content',()=>({
  loadEpubComic:async()=>({pages:Array.from({length:20},(_,index)=>({index}))}),
  loadEpubPage:jest.fn(async (_book:any,page:any)=>'file:///'+page.index),
}));
const volume={id:5,seriesId:1,title:'Book',filename:'book.epub',progress:0};
beforeEach(()=>{
  jest.clearAllMocks();
  jest.spyOn(Image,'getSize').mockImplementation(((uri:string,resolve:(w:number,h:number)=>void)=>{
    resolve(uri==='file:///19'?2400:1024,1600);
  }) as any);
});
afterEach(()=>{jest.restoreAllMocks()});

test('checks only eight end pages and keeps the wrap available until dismissed',async()=>{
  const result=await jacketPages(volume,undefined,()=>false);
  expect(loadEpubPage).toHaveBeenCalledTimes(8);
  expect(result.matches.map(m=>m.page)).toEqual([20]);
  expect(mockRelease).not.toHaveBeenCalled();
  await result.close();
  expect(mockRelease).toHaveBeenCalledTimes(1);
  expect(clearEpubSession).toHaveBeenCalledTimes(1);
});
test('only extracts a requested page and releases the source on invalid page numbers',async()=>{
  const result=await jacketPages(volume,9,()=>false);
  expect(result.matches).toEqual([]);
  expect(loadEpubPage).toHaveBeenCalledTimes(1);
  await result.close();
  await expect(jacketPages(volume,21,()=>false)).rejects.toThrow('1 到 20');
  expect(mockRelease).toHaveBeenCalledTimes(2);
});
