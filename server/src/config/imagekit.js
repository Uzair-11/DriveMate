const ImageKit = require('imagekit');

const imagekit = new ImageKit({
  publicKey: process.env.IMAGEKIT_PUBLIC_KEY || 'public_ltXVFlf2+XH5dT6mRFVtTzdAGRg=',
  privateKey: process.env.IMAGEKIT_PRIVATE_KEY || 'private_cp6qD3uCunEwP03UVU8P8L0peBc=',
  urlEndpoint: process.env.IMAGEKIT_URL_ENDPOINT || 'https://ik.imagekit.io/Shaikh11'
});

module.exports = imagekit;
