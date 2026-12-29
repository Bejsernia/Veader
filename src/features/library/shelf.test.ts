import { shelfItems } from './shelf';
import type { LibrarySeries } from '../../domain/models';

const series = [
  {id: 1, title:'B', tags:[], chapterCount:2, currentChapterNumber:1,currentChapterId:3,progress:1,updatedAt:4},
  {id: 2, title:'A', tags:[], chapterCount:4,currentChapterNumber:4,currentChapterId:7,progress:1,updatedAt:3},
  {id: 3, title:'C', tags:[{name:'Test'}],chapterCount:1,currentChapterId:null,updatedAt:9},
] as unknown as LibrarySeries[];

test('search combines with status and never confuses a completed middle volume with a finished series',()=>{
  expect(shelfItems(series,' test ','书名','未读')).toEqual([series[2]]);
  expect(shelfItems(series,'','默认顺序','在读')).toEqual([series[0]]);
  expect(shelfItems(series,'','默认顺序','已读完')).toEqual([series[1]]);
  expect(shelfItems(series,'B','默认顺序','已读完')).toEqual([]);
});

test('sorting leaves the library order intact',()=>{
  expect(shelfItems(series,'','卷数最多','全部作品').map(s=>s.id)).toEqual([2,1,3]);
  expect(shelfItems(series,'','最近阅读','全部作品').map(s=>s.id)).toEqual([1,2,3]);
  expect(shelfItems(series,'','最近添加','全部作品').map(s=>s.id)).toEqual([3,2,1]);
  expect(shelfItems(series,'','书名','全部作品').map(s=>s.id)).toEqual([2,1,3]);
  expect(series.map(s=>s.id)).toEqual([1,2,3]);
});
