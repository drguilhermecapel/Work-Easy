import { detectDocumentType, ImageMetadataError, stripStaticPhoto } from './image-metadata.ts';

export const REQUEST_PHOTO_LIMITS = {
  count: 3,
  fileBytes: 4 * 1024 * 1024,
  batchBytes: 8 * 1024 * 1024,
  side: 4096,
  pixels: 12_000_000,
} as const;

type PhotoProblem = 'quantity' | 'file_size' | 'batch_size' | 'format' | 'resolution' | ImageMetadataError['problem'];
export class RequestPhotoError extends Error {
  constructor(readonly problem: PhotoProblem) {
    super(problem);
    this.name = 'RequestPhotoError';
  }
}

export interface PreparedRequestPhoto {
  type: 'image/jpeg' | 'image/png';
  bytes: Uint8Array;
  width: number;
  height: number;
}

/** Used in the request-photo rehearsal. No file names, persistence or provider calls. */
export async function prepareRequestPhotos(files: readonly Blob[]): Promise<PreparedRequestPhoto[]> {
  if (!files.length || files.length > REQUEST_PHOTO_LIMITS.count) throw new RequestPhotoError('quantity');
  if (files.some(file => !file.size || file.size > REQUEST_PHOTO_LIMITS.fileBytes)) throw new RequestPhotoError('file_size');
  if (files.reduce((size, file) => size + file.size, 0) > REQUEST_PHOTO_LIMITS.batchBytes) {
    throw new RequestPhotoError('batch_size');
  }

  const result: PreparedRequestPhoto[] = [];
  for (const file of files) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = detectDocumentType(bytes);
    if ((type !== 'image/jpeg' && type !== 'image/png') || (file.type && file.type !== type)) {
      throw new RequestPhotoError('format');
    }
    try {
      const clean = stripStaticPhoto(bytes, type, (width, height) => {
        if (width > REQUEST_PHOTO_LIMITS.side || height > REQUEST_PHOTO_LIMITS.side ||
            width * height > REQUEST_PHOTO_LIMITS.pixels) throw new RequestPhotoError('resolution');
      });
      result.push({ type, ...clean });
    } catch (error) {
      if (error instanceof ImageMetadataError) throw new RequestPhotoError(error.problem);
      throw error;
    }
  }
  return result;
}
