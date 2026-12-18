100 screenshots x 3 runs

| Run                  | Change                                             | Joint (non-amb) | Category | Intent | Flip rate |
|----------------------|----------------------------------------------------|-----------------|----------|--------|-----------|
| baseline             |                                                    | 95.6%%          | 80.7%    | 92.7%  | 10.0%     |
| v2-prompt            | defined TRAVEL vs. ACTIVITY (distance/planning) and| 97.3%           | 90.7%    | 94.3%  | 13.0%     |
|                      | MEDIA vs. ACTIVITY (learning)                      |                 |          |        |           |
| v3-prompt            | MEDIA vs. ACTIVITY vs OTHER, restaurant is VISIT                        |                 |          |        |           |
| v4-prompt            |                                                    |                 |          |        |           |
|enum                  |                                                    |                 |          |        |           |
|temperature           |                                                    |                 |          |        |           |
|                      |                                                    |                 |          |        |           |
|                      |                                                    |                 |          |        |           |
|                      |                                                    |                 |          |        |           |

=== baseline (rescored) ===========================================================================================================
All                    category 80.7%   intent 92.7%   joint 78.7%   (300 runs, 0 off-list)
Non-ambiguous          category 96.9%   intent 95.6%   joint 95.6%   (225 runs, 0 off-list)
Ambiguous only         category 32.0%   intent 84.0%   joint 28.0%   (75 runs, 0 off-list)
Flip rate: 10.0% (10/100 screenshots changed answer between runs)

Confusion matrix (rows = true category, columns = predicted):
          food     shopping travel   activity event    media    other    INVALID  
food      69       0        0        0        0        0        0        0        
shopping  0        24       0        0        0        0        0        0        
travel    0        0        60       12       0        0        0        0        
activity  0        0        16       26       0        0        0        0        
event     0        0        0        0        6        0        0        0        
media     0        1        0        2        0        57       0        0        
other     0        6        0        14       0        7        0        0        

Per-class (category):
food       n=69   precision 100%  recall 100%
shopping   n=24   precision 77%  recall 100%
travel     n=72   precision 79%  recall 83%
activity   n=42   precision 48%  recall 62%
event      n=6    precision 100%  recall 100%
media      n=60   precision 89%  recall 95%
other      n=27   precision n/a  recall 0%

=== prompt-v2 =========================================================================================================
All                    category 90.7%   intent 94.3%   joint 88.0%   (300 runs, 0 off-list)
Non-ambiguous          category 98.7%   intent 98.7%   joint 97.3%   (225 runs, 0 off-list)
Ambiguous only         category 66.7%   intent 81.3%   joint 60.0%   (75 runs, 0 off-list)
Flip rate: 13.0% (13/100 screenshots changed answer between runs)

Confusion matrix (rows = true category, columns = predicted):
          food     shopping travel   activity event    media    other    INVALID  
food      69       0        0        0        0        0        0        0        
shopping  0        24       0        0        0        0        0        0        
travel    0        0        72       0        0        0        0        0        
activity  0        0        3        40       0        2        0        0        
event     0        0        0        0        6        0        0        0        
media     0        0        0        3        0        57       0        0        
other     0        3        0        8        0        9        4        0        

Per-class (category):
food       n=69   precision 100%  recall 100%
shopping   n=24   precision 89%  recall 100%
travel     n=72   precision 96%  recall 100%
activity   n=45   precision 78%  recall 89%
event      n=6    precision 100%  recall 100%
media      n=60   precision 84%  recall 95%
other      n=24   precision 100%  recall 17%