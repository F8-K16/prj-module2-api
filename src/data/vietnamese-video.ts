const vietnameseMark =
  /[ăâêôơưđảạấầẩẫậắằẳẵặẻẽẹếềểễệỉĩịỏõọốồổỗộớờởỡợủũụứừửữựỳỷỹỵ]/i;

const vietnameseArtist =
  /sơn tùng|son tung|m-tp|mono official|hieuthuhai|hiếu thứ hai|\btlinh\b|mỹ tâm|my tam|\bamee\b|hoàng dũng|hoang dung|soobin|wren evans|đức phúc|duc phuc|tăng duy tân|tang duy tan|\berik\b|justatee|rhymastic|low g|noo phước|noo phuoc|đen vâu|den vau|hoà minzy|hòa minzy|bích phương|phương ly|datkaa|dat kaa|\b7dnight\b|\bobito\b|wxrdie|\bmck\b|pháp kiều|rhyder|minh hằng|hà anh tuấn|quân a\.?p|văn mai hương|hồ ngọc hà|đông nhi|chi pu|suboi|\bbinz\b|kai đinh|hoàng thùy linh|hoàng thuỳ linh|tóc tiên|grey d|2pillz|space speakers|st\.319|vie channel|superbrothers|lil wuyn|juky san|cá hồi hoang|quang hùng|quang hung|dương domic|duong domic|7uppercuts|da lab|chillies|vũ cát tường|vu cat tuong|thiều bảo trâm|uyển linh|uyên linh|tăng phúc|hà lê|miu lê|trung quân|bùi anh tuấn|hà nhi|hayho|\blyly\b|\bandree\b|spacespeakers|phuong ly/i;

const skipVideo =
  /reaction|karaoke|playlist|livestream|visualizer|lyrics?\s+video|\bmv\s+lyrics\b|\bmaking\b|\bremix\b|\breup\b|sped up|slowed|tiktok|\(audio\)|audio only/i;

export function isRejectedVideo(title: string, channel: string): boolean {
  return skipVideo.test(`${title} ${channel}`);
}

export function isVietnameseMusicVideo(title: string, channel: string): boolean {
  const blob = `${title} ${channel}`;
  if (isRejectedVideo(title, channel)) return false;
  return vietnameseMark.test(blob) || vietnameseArtist.test(blob);
}
