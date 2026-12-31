import { deleteSource, listSources, renameSource, saveSource, setSourceEnabled, updateSource } from '../library';
import type { SourceRepository } from '../domain/repositories';
import type { StoredSource } from '../domain/models';

export const sourceRepository: SourceRepository = {
  list: listSources,
  save: (type: StoredSource['type'], name: string, endpoint: string, bookCount?: number) => saveSource(type, name, endpoint, bookCount),
  rename: renameSource,
  update: updateSource,
  remove: deleteSource,
  setEnabled: setSourceEnabled,
};
