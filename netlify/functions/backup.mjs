/* Hair Finance — функция Netlify: копия данных файлом для Telegram на Android. Вся логика — в server/backup-core.mjs.
   Токен бота — переменная окружения BOT_TOKEN в настройках сайта Netlify (вписывает владелец; в код и git не попадает). */
import { getStore } from '@netlify/blobs';
import { handle } from '../../server/backup-core.mjs';

const token = () => (globalThis.Netlify && globalThis.Netlify.env ? globalThis.Netlify.env.get('BOT_TOKEN') : process.env.BOT_TOKEN);

export default async (req) => handle(req, { store: getStore('arkad-backup'), botToken: token() });

export const config = { path: '/api/backup' };
