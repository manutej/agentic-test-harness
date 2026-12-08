# every pair (a, b) with a, b < 16: a + b == b + a
def check(a, b):
  return (a + b) == (b + a)

def all_b(a, b):
  if b == 16:
    return 1
  else:
    if check(a, b):
      return all_b(a, b + 1)
    else:
      return 0

def all_a(a):
  if a == 16:
    return 1
  else:
    if all_b(a, 0) == 1:
      return all_a(a + 1)
    else:
      return 0

def main():
  return all_a(0)
