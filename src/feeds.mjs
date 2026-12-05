import {createHmac} from 'node:crypto';

// A game URL has a scoped read credential. It cannot be changed into another
// game's URL or the combined feed by editing the path.
export function gameReadToken(readToken,gameId) {
  return createHmac('sha256',readToken).update('gacha-calendar/game/v1/'+gameId).digest('base64url').slice(0,32);
}

export function groupReadToken(readToken,groupId) {
  return createHmac('sha256',readToken).update('gacha-calendar/group/v1/'+groupId).digest('base64url').slice(0,32);
}

export function groupFeedPath(id,readToken,groupId) {
  return `/cal/${id}/${groupReadToken(readToken,groupId)}/groups/${encodeURIComponent(groupId)}.ics`;
}

export function feedReadToken(readToken,feed) {
  return feed.groupId?groupReadToken(readToken,feed.groupId):feed.gameId?gameReadToken(readToken,feed.gameId):readToken;
}

// The ID is independent of the group's name and membership. Missing/deleted
// groups resolve to an empty calendar so existing clients can remove old events.
export function calendarScope(preferences,feed,byID) {
  if(feed.groupId){
    const group=preferences.groups?.find(group=>group.id===feed.groupId),gameIds=group?.gameIds||[];
    return {games:preferences.games.filter(game=>gameIds.includes(game.id)),options:{gameIds,calendarName:group?.name||'已删除的分组'}};
  }
  if(feed.gameId){
    const game=byID.get(feed.gameId);if(!game)return null;
    return {games:preferences.games.filter(choice=>choice.id===game.id),options:{gameId:game.id,gameName:game.name}};
  }
  return {games:preferences.games,options:{}};
}

export function calendarFeedPath(id,readToken,gameId=null) {
  return gameId===null?`/cal/${id}/${readToken}.ics`:`/cal/${id}/${gameReadToken(readToken,gameId)}/${encodeURIComponent(gameId)}.ics`;
}

export function parseCalendarPath(pathname) {
  const group=pathname.match(/^\/cal\/([\w-]{32})\/([\w-]{32})\/groups\/([\w-]{16,64})\.ics$/);
  if(group)return {id:group[1],token:group[2],gameId:null,groupId:group[3]};
  const match=pathname.match(/^\/cal\/([\w-]{32})\/([\w-]{32})(?:\/([\w-]{1,80}))?\.ics$/);
  return match?{id:match[1],token:match[2],gameId:match[3]||null}:null;
}
