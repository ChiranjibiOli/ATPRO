// Optional JPEG previews are kept only while the review is pending.
// In-person inspection of the originals remains mandatory for approval.
export function documentsFor(user, vehicles) {
  const fields = [{ key: 'identity', label: 'Photo ID' }];
  if (user.role === 'farmer') fields.push({ key: 'farm', label: 'Farm or cooperative record' });
  else {
    fields.push({ key: 'licence', label: 'Driving licence' });
    for (const vehicle of vehicles)
      fields.push({ key: vehicle.id, label: 'Registration · ' + vehicle.registrationPlate });
  }
  return fields;
}

function validPhoto(data) {
  if (typeof data !== 'string' || data.length > 420000 || data.length < 80) return false;
  const bytes = Buffer.from(data, 'base64');
  if (
    bytes.toString('base64') !== data ||
    bytes.readUInt16BE(0) !== 0xffd8 ||
    bytes.readUInt16BE(bytes.length - 2) !== 0xffd9
  )
    return false;
  // Only accept bounded baseline/progressive JPEG frames. No SVG or arbitrary files.
  let frame = false;
  for (let pos = 2; pos + 10 < bytes.length;) {
    if (bytes[pos] !== 255) return false;
    const marker = bytes[pos + 1],
      size = bytes.readUInt16BE(pos + 2);
    if (size < 2 || pos + 2 + size >= bytes.length) return false;
    if (marker === 0xda) return frame;
    if (marker === 0xc0 || marker === 0xc2) {
      const height = bytes.readUInt16BE(pos + 5),
        width = bytes.readUInt16BE(pos + 7);
      if (frame || size < 8 || !width || !height || Math.max(width, height) > 1600) return false;
      frame = true;
    }
    pos += size + 2;
  }
  return false;
}

export function documentSubmission(user, vehicles, input) {
  const fields = documentsFor(user, vehicles);
  if (input === undefined) return { method: 'in_person' };
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    Object.keys(input).length !== fields.length ||
    !fields.every(({ key }) => Object.hasOwn(input, key) && validPhoto(input[key]))
  )
    return { error: 'Attach one clear photo for each document or choose an in-person review.' };
  return { method: 'photos', photos: input };
}
