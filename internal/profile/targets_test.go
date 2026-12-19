package profile

import "testing"

// Worked examples, calculated by hand from Mifflin-St Jeor:
//
//	male 30 y, 175 cm, 70 kg: 10*70 + 6.25*175 - 5*30 + 5 = 1648.75 kcal at rest
//	× 1.55 (moderate)        = 2555.56 → maintenance 2560
//	× 0.8 (lose fat)         = 2044.45 → 2040
func TestSuggest(t *testing.T) {
	tests := []struct {
		name        string
		stats       Stats
		wantKcal    int
		wantProtein int
	}{
		{
			name:     "man, moderate activity, maintain",
			stats:    Stats{Sex: Male, Age: 30, HeightCm: 175, WeightTenthsKg: 700, Activity: Moderate, Goal: Maintain},
			wantKcal: 2560, wantProtein: 126,
		},
		{
			name:     "man, moderate activity, lose fat",
			stats:    Stats{Sex: Male, Age: 30, HeightCm: 175, WeightTenthsKg: 700, Activity: Moderate, Goal: LoseFat},
			wantKcal: 2040, wantProtein: 126,
		},
		{
			// 10*55 + 6.25*160 - 5*28 - 161 = 1249 × 1.375 = 1717.4 → 1720; × 0.8 = 1373.9 → 1370
			name:     "woman, light activity, lose fat",
			stats:    Stats{Sex: Female, Age: 28, HeightCm: 160, WeightTenthsKg: 550, Activity: Light, Goal: LoseFat},
			wantKcal: 1370, wantProtein: 99,
		},
		{
			// 10*80 + 6.25*180 - 5*40 + 5 = 1730 × 1.725 = 2984.3 → 2980
			name:     "man, very active, maintain, fractional weight",
			stats:    Stats{Sex: Male, Age: 40, HeightCm: 180, WeightTenthsKg: 800, Activity: VeryActive, Goal: Maintain},
			wantKcal: 2980, wantProtein: 144,
		},
		{
			// 10*72.5 + 6.25*170 - 5*35 + 5 = 1617.5 × 1.2 = 1941 → 1940
			name:     "man, sedentary, maintain, weight with a decimal",
			stats:    Stats{Sex: Male, Age: 35, HeightCm: 170, WeightTenthsKg: 725, Activity: Sedentary, Goal: Maintain},
			wantKcal: 1940, wantProtein: 131,
		},
		{
			// 10*45 + 6.25*150 - 5*40 - 161 = 1026.5 × 1.2 = 1231.8; × 0.8 = 985 → floor 1200
			name:     "woman, lose fat, floor applies",
			stats:    Stats{Sex: Female, Age: 40, HeightCm: 150, WeightTenthsKg: 450, Activity: Sedentary, Goal: LoseFat},
			wantKcal: 1200, wantProtein: 81,
		},
		{
			// 10*50 + 6.25*160 - 5*60 + 5 = 1205 × 1.2 = 1446: already under the 1500 floor,
			// so the deficit is skipped rather than pushing the target up above maintenance.
			name:     "man, lose fat, maintenance already below floor",
			stats:    Stats{Sex: Male, Age: 60, HeightCm: 160, WeightTenthsKg: 500, Activity: Sedentary, Goal: LoseFat},
			wantKcal: 1450, wantProtein: 90,
		},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got := Suggest(tc.stats)
			if got.Kcal != tc.wantKcal || got.ProteinG != tc.wantProtein {
				t.Errorf("Suggest = %d kcal, %d g protein; want %d kcal, %d g", got.Kcal, got.ProteinG, tc.wantKcal, tc.wantProtein)
			}
			if got.KcalWhy == "" || got.ProteinWhy == "" {
				t.Errorf("Suggest left a why line empty: %+v", got)
			}
		})
	}
}
