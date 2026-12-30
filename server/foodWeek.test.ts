import { expect, it } from "vitest";
import { foodWeek } from "../shared/foodWeek";

const now = Date.UTC(2026,11,30,18);
const day = 86_400_000;
const hour = 3600000;
const meal = (id:number, loggedAt:number, name="Rice") => ({id, loggedAt, foods: [{name},{name:name.toLowerCase()}]});
const check = (id:number, loggedAt:number, type="gas") => ({id, loggedAt, type, severity:3});

it("counts a multi-symptom entry once per meal, separates missing check-ins and ignores incomplete windows", () => {
  const meals = [meal(1,now-day),meal(2,now-2*day),meal(3,now-3*day),meal(4,now-hour)];
  const checks = [check(1,now-day+hour),check(2,now-day+hour,"bloating"),check(3,now-2*day+hour,"better_sleep")];
  const r = foodWeek(meals,checks,now,"America/Los_Angeles");
  expect(r.current).toMatchObject({meals:4,mealDays:4,positiveDays:1,checkDays:2,symptomDays:1,eligible:3,followed:2});
  expect(r.foods).toEqual([{name:"Rice",days:3,meals:3,symptoms:1,positiveOnly:1,missing:1}]);
  expect(r.pattern).toBeUndefined();
});
it("uses local midnight and keeps adjacent weeks distinct across daylight saving", () => {
  const n=Date.parse("2026-03-12T02:00:00Z");
  const r=foodWeek([meal(1, Date.parse("2026-03-05T07:59:59Z")),meal(2,Date.parse("2026-03-05T08:00:00Z"))],[],n,"America/Los_Angeles");
  expect(r.current.meals).toBe(1);
  expect(r.previous.meals).toBe(1);
  expect(r.current.start).toBe(Date.UTC(2026,2,5));
});
it("assigns a check-in to the most recent meal and never counts a future entry", () => {
  const r=foodWeek([meal(1,now-day),meal(2,now-day+hour,"Soup"),meal(3,now-2*day),meal(4,now+hour)], [check(1,now-day+2*hour)],now,"UTC");
  expect(r.current.meals).toBe(3);
  expect(r.foods[0].missing).toBe(2);
  expect(r.current.followed).toBe(1);
});
it("offers an explanation only for a qualifying pattern inside that week", () => {
  const dates=Array.from({length:5},(_,i)=>now-(i+1)*day);
  const meals=dates.flatMap((ms,i)=>[meal(2*i,ms,"Milk"),meal(2*i+1,ms+8*hour,"Rice")]);
  const checks=dates.map((ms,i)=>check(i,ms+hour,"bloating"));
  expect(foodWeek(meals,checks,now,"UTC").pattern).toMatchObject({hits:5,otherHits:0,exposures:5});
  expect(foodWeek(meals,checks,now,"UTC",1).pattern).toBeUndefined();
});
