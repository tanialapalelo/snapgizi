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

// Worked examples of the carb and fat split. Fat is 27.5% of kcal at 9 kcal/g;
// carbs are what is left after protein (4 kcal/g) and fat, at 4 kcal/g.
//
//	2040 kcal, 126 g protein: fat 2040×0.275/9 = 62.33 → 62.3 g (rounded once, in tenths: 623)
//	                          carbs (2040 − 504 − 560.7)/4 = 243.83 → 243.8 g
func TestMacros(t *testing.T) {
	tests := []struct {
		name               string
		kcal, protein      int
		wantCarbs, wantFat int // tenths of a gram
	}{
		{"2040 kcal, 126 g protein", 2040, 126, 2438, 623},
		{"2560 kcal, 126 g protein", 2560, 126, 3381, 782},      // fat 78.2, carbs (2560-504-703.8)/4 = 338.05
		{"1370 kcal, 99 g protein", 1370, 99, 1492, 419},        // fat 41.86, carbs (1370-396-377.1)/4 = 149.2
		{"1200 kcal, 81 g protein", 1200, 81, 1364, 367},        // fat 36.67, carbs (1200-324-330.3)/4 = 136.4
		{"protein alone covers the calories", 800, 400, 0, 244}, // carbs never negative
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			carbs, fat := Macros(tc.kcal, tc.protein)
			if carbs != tc.wantCarbs || fat != tc.wantFat {
				t.Errorf("Macros(%d, %d) = carbs %d, fat %d tenths; want %d, %d", tc.kcal, tc.protein, carbs, fat, tc.wantCarbs, tc.wantFat)
			}
		})
	}
}

// Protein + carbs + fat in kcal add up to the calorie target, within rounding.
func TestMacros_AddUpToCalories(t *testing.T) {
	for kcal := 1200; kcal <= 4000; kcal += 10 {
		for _, protein := range []int{60, 99, 126, 180} {
			carbs, fat := Macros(kcal, protein)
			if carbs == 0 {
				continue // protein+fat already cover the calories
			}
			// kcal × 10 so tenths stay integers: 4·P·10 + 4·carbsTenths + 9·fatTenths.
			total10 := 40*protein + 4*carbs + 9*fat
			if diff := total10 - 10*kcal; diff < -20 || diff > 20 { // within 2 kcal
				t.Errorf("kcal %d, protein %d: macros add up to %.1f kcal", kcal, protein, float64(total10)/10)
			}
		}
	}
}
