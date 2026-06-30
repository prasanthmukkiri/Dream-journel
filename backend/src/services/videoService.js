const axios = require('axios');
const FormData = require('form-data');
const cloudinary = require('cloudinary').v2;
const logger = require('../config/logger');

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

async function generateDreamVideo(dreamId, imageUrl, pool) {
  if (!process.env.STABILITY_API_KEY || !imageUrl) return null;

  try {
    logger.info('Generating dream video', { dreamId });

    // Download the source image
    const imageRes = await axios.get(imageUrl, { responseType: 'arraybuffer' });
    const imageBuffer = Buffer.from(imageRes.data);

    // Send to Stability AI Stable Video Diffusion
    const form = new FormData();
    form.append('image', imageBuffer, { filename: 'dream.png', contentType: 'image/png' });
    form.append('seed', '0');
    form.append('cfg_scale', '2.5');
    form.append('motion_bucket_id', '40');

    const genRes = await axios.post(
      'https://api.stability.ai/v2beta/image-to-video',
      form,
      {
        headers: {
          ...form.getHeaders(),
          Authorization: `Bearer ${process.env.STABILITY_API_KEY}`,
        },
      }
    );

    const generationId = genRes.data.id;
    if (!generationId) throw new Error('No generation ID returned');

    // Poll for completion (max 3 minutes)
    let videoBuffer = null;
    for (let i = 0; i < 36; i++) {
      await new Promise(r => setTimeout(r, 5000));
      try {
        const pollRes = await axios.get(
          `https://api.stability.ai/v2beta/image-to-video/result/${generationId}`,
          {
            headers: {
              Authorization: `Bearer ${process.env.STABILITY_API_KEY}`,
              Accept: 'video/*',
            },
            responseType: 'arraybuffer',
          }
        );
        if (pollRes.status === 200) {
          videoBuffer = Buffer.from(pollRes.data);
          break;
        }
      } catch (e) {
        if (e.response?.status === 202) continue; // still processing
        throw e;
      }
    }

    if (!videoBuffer) throw new Error('Video generation timed out');

    // Upload to Cloudinary
    const { secure_url: videoUrl, public_id: videoPid } = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        { resource_type: 'video', folder: 'echo-dreams/videos', public_id: `dream_${dreamId}` },
        (err, result) => err ? reject(err) : resolve(result)
      );
      stream.end(videoBuffer);
    });

    // Save to database
    await pool.query(
      'UPDATE dreams SET video_url = $1, video_public_id = $2 WHERE id = $3',
      [videoUrl, videoPid, dreamId]
    );
    logger.info('Dream video generated', { dreamId, videoUrl });
    return videoUrl;
  } catch (err) {
    logger.error('Video generation failed', { dreamId, error: err.message });
    return null;
  }
}

module.exports = { generateDreamVideo };
