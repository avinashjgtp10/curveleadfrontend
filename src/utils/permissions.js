// Does this user hold a permission? Admins hold all of them. For staff, `user.permissions` is the list the
// server sent (the grants an admin set on the Staff page). If the list is missing (not loaded yet, or an
// older server) we show the control and let the server refuse, rather than hide everything by mistake.
export function can(user, key) {
  if (!user) return false;
  if (user.role === 'admin' || user.role === 'super_admin') return true;
  if (!Array.isArray(user.permissions)) return true;
  return user.permissions.includes(key);
}
