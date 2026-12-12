import multer from 'multer';
import path from 'path';
import fs from 'fs';

export function makeUploader(moduleName) {
  const uploadDir = path.join(process.cwd(), 'uploads', moduleName);

  if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
  }

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadDir),
    filename: (_req, file, cb) => {
      const safeName = `${Date.now()}_${file.originalname.replace(/\s+/g, '_')}`;
      cb(null, safeName);
    }
  });

  return multer({ storage });
}
