import { v2 as cloudinary } from 'cloudinary';
import { env } from '../config/env.js';

export function isCloudinaryConfigured() {
  return Boolean(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET);
}

export function getCloudinary() {
  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
    secure: true
  });
  return cloudinary;
}

export async function destroyPropertyImages(images = []) {
  if (!isCloudinaryConfigured() || !Array.isArray(images) || !images.length) return;
  const client = getCloudinary();
  const ids = images.map((img) => img?.publicId).filter(Boolean);
  if (!ids.length) return;
  await Promise.allSettled(ids.map((publicId) => client.uploader.destroy(publicId, { invalidate: true })));
}
