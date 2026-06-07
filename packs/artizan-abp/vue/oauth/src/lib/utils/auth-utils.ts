export function isTokenExpired(expireDate: number): boolean {
  const currentDate = new Date().getTime();
  return expireDate < currentDate;
}