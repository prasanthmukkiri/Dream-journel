const cloudinary = require('../config/cloudinary');

// Returns { url, publicId }
const uploadAudio = async (buffer) => {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { resource_type: 'video', folder: 'echo/audio', format: 'm4a' },
      (error, result) => {
        if (error) return reject(error);
        resolve({ url: result.secure_url, publicId: result.public_id });
      }
    );
    stream.end(buffer);
  });
};

// Returns { url, publicId }
const uploadImage = async (buffer) => {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        resource_type: 'image',
        folder: 'echo/dreams',
        format: 'webp',
        // Dream visuals don't need full 1024px "HD" fidelity — the feed shows
        // them small. Cap the long edge at 768px and compress more aggressively
        // (auto:eco) so images look softer and cost far less storage/bandwidth.
        // `crop: limit` only ever downscales, so it can't upscale a small image.
        transformation: [{ width: 768, height: 768, crop: 'limit', quality: 'auto:eco', fetch_format: 'webp' }],
      },
      (error, result) => {
        if (error) return reject(error);
        resolve({ url: result.secure_url, publicId: result.public_id });
      }
    );
    stream.end(buffer);
  });
};

// Returns [{ url, publicId }, ...]
const uploadImages = async (buffers) => {
  return Promise.all(buffers.map(buf => uploadImage(buf)));
};

const deleteByPublicId = async (publicId, resourceType = 'image') => {
  if (!publicId) return;
  const result = await cloudinary.uploader.destroy(publicId, { resource_type: resourceType });
  if (result.result !== 'ok') {
    console.warn(`[Cloudinary] delete "${publicId}" → ${result.result}`);
  }
};

// Legacy fallback: extract public_id from a stored Cloudinary URL
const extractPublicId = (url) => {
  if (!url) return null;
  const parts = url.split('/');
  const uploadIndex = parts.indexOf('upload');
  if (uploadIndex === -1) return null;
  let startIndex = uploadIndex + 1;
  if (/^v\d+$/.test(parts[startIndex])) startIndex++;
  return parts.slice(startIndex).join('/').replace(/\.[^/.]+$/, '') || null;
};

module.exports = { uploadAudio, uploadImage, uploadImages, deleteByPublicId, extractPublicId };
