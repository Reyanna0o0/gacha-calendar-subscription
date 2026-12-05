import {createHmac} from 'node:crypto';

// A game URL has a scoped read credential. It cannot be changed into another
// game's URL or the combined feed by editing the path.
export function gameReadToken(readToken,gameId) {
  return createHmac('sha256',readToken).update('gacha-calendar/game/v1/'+gameId).digest('base64url').slice(0,32);
}

export function calendarFeedPath(id,readToken,gameId=null) {
  return gameId===null?`/cal/${id}/${readToken}.ics`:`/cal/${id}/${gameReadToken(readToken,gameId)}/${encodeURIComponent(gameId)}.ics`;
}

export function parseCalendarPath(pathname) {
  const match=pathname.match(/^\/cal\/([\w-]{32})\/([\w-]{32})(?:\/([\w-]{1,80}))?\.ics$/);
  return match?{id:match[1],token:match[2],gameId:match[3]||null}:null;
}
